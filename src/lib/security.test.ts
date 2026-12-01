import { describe, it, expect, beforeEach } from 'vitest';
import {
  escapeCSVField,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  parseTransactionsCSV,
  sanitizeCSVFormulaCell,
} from './csvAndPdf';
import {
  hashPassword,
  MAX_BACKUP_JSON_BYTES,
  validateBackupJSON,
  validatePasswordPolicy,
  verifyPassword,
} from '@/services/storage';
import { translateAuthError } from '@/services/supabaseClient';
import { isPrivatePath, MODULE_TO_PATH } from './router';
import {
  clearSecurityEventLog,
  getRecentSecurityEvents,
  logSecurityEvent,
  sanitizeSecurityMeta,
} from './securityLog';

describe('Segurança — Proteção contra CSV Formula Injection e Importação CSV', () => {
  it('neutraliza fórmulas perigosas iniciadas por =, +, -, @, tab e CR', () => {
    expect(sanitizeCSVFormulaCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeCSVFormulaCell('+cmd|\' /C calc\'!A0')).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCSVFormulaCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCSVFormulaCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(sanitizeCSVFormulaCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeCSVFormulaCell('  =HYPERLINK("https://evil.test")')).toBe(
      `'  =HYPERLINK("https://evil.test")`
    );
  });

  it('preserva textos comuns e valores monetários formatados sem corrompê-los', () => {
    expect(escapeCSVField('Supermercado Central')).toBe('Supermercado Central');
    expect(escapeCSVField('1250,50')).toBe('1250,50');
    expect(escapeCSVField('Compra; com ponto e vírgula')).toBe('"Compra; com ponto e vírgula"');
  });

  it('rejeita arquivo CSV acima do limite máximo de 2 MB', () => {
    const oversized = 'Data;Tipo;Descrição;Categoria;Valor\n' + 'a'.repeat(MAX_CSV_BYTES + 100);
    const res = parseTransactionsCSV(oversized);
    expect(res.transactions).toHaveLength(0);
    expect(res.errors[0]).toContain('2 MB');
  });

  it('rejeita arquivo CSV acima do limite máximo de linhas', () => {
    const header = 'Data;Tipo;Descrição;Categoria;Valor';
    const row = '01/12/2026;Despesa;Café;Alimentação;10,00';
    const csv = [header, ...Array.from({ length: MAX_CSV_ROWS + 5 }, () => row)].join('\n');
    const res = parseTransactionsCSV(csv);
    expect(res.transactions).toHaveLength(0);
    expect(res.errors[0]).toContain(String(MAX_CSV_ROWS));
  });

  it('saneia caracteres de controle e rejeita valores inválidos ou exorbitantes no CSV', () => {
    const csv = [
      'Data;Tipo;Descrição;Categoria;Valor;Pagamento;TipoDesp;Recorrencia;Obs',
      '01/12/2026;Despesa;Almoço\x00\x07 Executivo;Alimentação;45,90;PIX;Variável;Única;Nota\x1F limpa',
      '99/99/2026;Despesa;Data quebrada;Outros;10,00;;;;',
      '01/12/2026;Despesa;Valor zero;Outros;0,00;;;;',
    ].join('\n');
    const res = parseTransactionsCSV(csv);
    expect(res.transactions).toHaveLength(1);
    expect(res.transactions[0].description).toBe('Almoço Executivo');
    expect(res.transactions[0].notes).toBe('Nota limpa');
    expect(res.transactions[0].amountCents).toBe(4590);
    expect(res.errors).toHaveLength(2);
  });
});

describe('Segurança — Validação de Backup JSON e Anti-Prototype Pollution', () => {
  const validBackup = () => ({
    ownerUserId: 'usr-1',
    profile: {
      name: 'Usuário Teste',
      email: 'teste@exemplo.com',
      monthlyIncomeCents: 500000,
      initialBalanceCents: 100000,
      financialObjectives: [],
      currency: 'BRL',
      theme: 'light',
      budgetAlertWarningPct: 70,
      budgetAlertCriticalPct: 90,
      notifications: {
        budgetAlerts: true,
        invoiceDueAlerts: true,
        goalReminders: true,
        savingsTips: true,
      },
      onboardingCompleted: true,
    },
    customCategories: [],
    transactions: [
      {
        id: 'tx-1',
        type: 'income',
        description: 'Salário',
        amountCents: 500000,
        category: 'Salário',
        date: '2026-12-01',
        recurrence: 'mensal',
        notes: '',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    budgets: {},
    recommendationStates: {},
    goals: [],
    emergencyReserve: {
      monthlyEssentialExpensesCents: 0,
      coverageMonths: 6,
      currentReserveCents: 0,
      plannedMonthlyContributionCents: 0,
      history: [],
    },
    investments: [],
    creditCards: [],
    cardPurchases: [],
    paidInvoices: {},
  });

  it('rejeita JSON com tentativa de Prototype Pollution (__proto__ / constructor)', () => {
    const malicious =
      '{"__proto__":{"isAdmin":true},"profile":{"name":"A"},"transactions":[],"goals":[],"investments":[],"creditCards":[]}';
    const res = validateBackupJSON(malicious);
    expect(res.ok).toBe(false);
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it('rejeita backup JSON acima de 5 MB', () => {
    const huge = '{"pad":"' + 'x'.repeat(MAX_BACKUP_JSON_BYTES + 10) + '"}';
    const res = validateBackupJSON(huge);
    expect(res.ok).toBe(false);
  });

  it('rejeita backup com transação malformada (valor negativo ou data inválida)', () => {
    const bad = validBackup();
    bad.transactions[0].amountCents = -500;
    expect(validateBackupJSON(JSON.stringify(bad)).ok).toBe(false);

    const badDate = validBackup();
    badDate.transactions[0].date = '2026/12/01';
    expect(validateBackupJSON(JSON.stringify(badDate)).ok).toBe(false);
  });

  it('aceita e saneia um backup JSON válido do FinanSmart', () => {
    const res = validateBackupJSON(JSON.stringify(validBackup()));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.transactions).toHaveLength(1);
      expect(res.data.transactions[0].amountCents).toBe(500000);
    }
  });
});

describe('Segurança — Política de Senhas, Hash PBKDF2 e Erros de Autenticação', () => {
  it('exige mínimo de 8 caracteres e suporta senhas longas até 128 caracteres', () => {
    expect(validatePasswordPolicy('123456').ok).toBe(false);
    expect(validatePasswordPolicy('1234567').ok).toBe(false);
    expect(validatePasswordPolicy('SenhaSegura2026!').ok).toBe(true);
    expect(validatePasswordPolicy('uma frase longa de alta entropia com espacos 2026').ok).toBe(
      true
    );
    expect(validatePasswordPolicy('a'.repeat(129)).ok).toBe(false);
  });

  it('deriva hash PBKDF2-SHA256 com salt único e valida corretamente', async () => {
    const h1 = await hashPassword('MinhaSenhaForte2026', 'salt-A');
    const h2 = await hashPassword('MinhaSenhaForte2026', 'salt-B');
    expect(h1.startsWith('pbkdf2v1:')).toBe(true);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('MinhaSenhaForte2026', 'salt-A', h1)).toBe(true);
    expect(await verifyPassword('SenhaErrada2026', 'salt-A', h1)).toBe(false);
  });

  it('nunca expõe mensagens cruas internas do servidor em translateAuthError', () => {
    const rawInternal = 'pq: relation "auth.users" syntax error near pg_catalog internal stack';
    const translated = translateAuthError(rawInternal);
    expect(translated).not.toContain('pg_catalog');
    expect(translated).not.toContain('auth.users');
    expect(translateAuthError('Invalid login credentials')).toBe('E-mail ou senha incorretos.');
  });
});

describe('Segurança — Guarda de Rotas Privadas e Logs Sanitizados', () => {
  beforeEach(() => {
    clearSecurityEventLog();
  });

  it('classifica corretamente todas as rotas privadas vs públicas', () => {
    const privateRoutes = [...Object.values(MODULE_TO_PATH), '/app', '/movimentacoes'];
    for (const path of privateRoutes) {
      expect(isPrivatePath(path)).toBe(true);
    }

    const publicRoutes = [
      '/',
      '/sobre',
      '/landing',
      '/login',
      '/cadastro',
      '/recuperar-senha',
      '/privacidade',
      '/termos',
    ];
    for (const path of publicRoutes) {
      expect(isPrivatePath(path)).toBe(false);
    }
  });

  it('redige e-mails, senhas, tokens JWT e valores financeiros nos logs de segurança', () => {
    const sanitized = sanitizeSecurityMeta({
      email: 'cliente@exemplo.com',
      password: 'segredo-super-confidencial',
      accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature',
      amountCents: 995000,
      note: 'falha para cliente@exemplo.com',
      status: 401,
      mode: 'supabase',
    });

    expect(sanitized.email).toBe('[REDACTED]');
    expect(sanitized.password).toBe('[REDACTED]');
    expect(sanitized.accessToken).toBe('[REDACTED]');
    expect(sanitized.amountCents).toBe('[REDACTED]');
    expect(sanitized.note).toBe('[REDACTED]');
    expect(sanitized.status).toBe(401);
    expect(sanitized.mode).toBe('supabase');

    logSecurityEvent('auth_login_failed', { status: 401, email: 'leak@test.com' });
    const events = getRecentSecurityEvents();
    expect(events).toHaveLength(1);
    expect(events[0].meta.email).toBe('[REDACTED]');
  });
});
