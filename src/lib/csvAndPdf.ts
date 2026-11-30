import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  RECURRENCE_LABELS,
  Transaction,
  UserFinancialData,
} from '@/types/finance';
import {
  getAvailableBalanceCents,
  getMonthMetrics,
  getNetWorthCents,
  getTotalInvestmentsCurrentCents,
} from './analytics';
import { formatDateBR, formatMonthLabel, parseDateBRToISO, todayISO } from './date';
import { formatBRL, formatPercent, fromCents, parseBRLToCents } from './money';

function escapeCSVField(value: string): string {
  const safe = String(value ?? '');
  if (safe.includes(';') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function triggerFileDownload(content: string | Blob, filename: string, mimeType?: string) {
  const blob =
    content instanceof Blob
      ? content
      : new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exporta transações em CSV compatível com Excel PT-BR (separador ';' e BOM UTF-8).
 */
export function exportTransactionsCSV(transactions: Transaction[], filename = 'finansmart-movimentacoes.csv') {
  const headers = [
    'Data',
    'Tipo',
    'Descrição',
    'Categoria',
    'Valor (R$)',
    'Forma de Pagamento',
    'Fixa/Variável',
    'Recorrência',
    'Observações',
  ];

  const rows = transactions.map((t) => [
    formatDateBR(t.date),
    t.type === 'income' ? 'Receita' : 'Despesa',
    t.description,
    t.category,
    fromCents(t.amountCents).toFixed(2).replace('.', ','),
    t.paymentMethod ? PAYMENT_METHOD_LABELS[t.paymentMethod] : '-',
    t.type === 'expense' ? (t.expenseType === 'fixa' ? 'Fixa' : 'Variável') : '-',
    RECURRENCE_LABELS[t.recurrence] || 'Única',
    t.notes || '',
  ]);

  const csvLines = [
    headers.map(escapeCSVField).join(';'),
    ...rows.map((r) => r.map(escapeCSVField).join(';')),
  ];

  const bom = '\uFEFF';
  triggerFileDownload(bom + csvLines.join('\r\n'), filename, 'text/csv;charset=utf-8');
}

export interface ParsedCSVResult {
  transactions: Omit<Transaction, 'id' | 'createdAt'>[];
  errors: string[];
}

/**
 * Importa movimentações a partir de arquivo CSV (aceita separador ';' ou ',', datas DD/MM/AAAA ou AAAA-MM-DD).
 */
export function parseTransactionsCSV(csvText: string): ParsedCSVResult {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      transactions: [],
      errors: ['O arquivo CSV precisa conter um cabeçalho e ao menos uma linha de dados.'],
    };
  }

  const delimiter = lines[0].includes(';') ? ';' : ',';

  const splitLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const transactions: Omit<Transaction, 'id' | 'createdAt'>[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 5) {
      errors.push(`Linha ${i + 1}: quantidade insuficiente de colunas (esperado ao menos 5).`);
      continue;
    }

    const [rawDate, rawType, rawDesc, rawCat, rawVal, rawPay, rawKind, rawRec, rawNotes] = cols;
    const isoDate = parseDateBRToISO(rawDate);
    if (!isoDate) {
      errors.push(`Linha ${i + 1}: data inválida ("${rawDate}"). Use DD/MM/AAAA.`);
      continue;
    }

    const typeNorm = rawType.toLowerCase();
    const type: 'income' | 'expense' =
      typeNorm.includes('receita') || typeNorm === 'income' || typeNorm === 'entrada'
        ? 'income'
        : 'expense';

    const amountCents = Math.abs(parseBRLToCents(rawVal));
    if (amountCents <= 0) {
      errors.push(`Linha ${i + 1}: valor inválido ("${rawVal}").`);
      continue;
    }

    const description = rawDesc || 'Lançamento importado';
    const defaultCat =
      type === 'income'
        ? DEFAULT_INCOME_CATEGORIES[DEFAULT_INCOME_CATEGORIES.length - 1]
        : DEFAULT_EXPENSE_CATEGORIES[DEFAULT_EXPENSE_CATEGORIES.length - 1];
    const category = rawCat || defaultCat;

    const recNorm = (rawRec || '').toLowerCase();
    const recurrence: Transaction['recurrence'] = recNorm.includes('seman')
      ? 'semanal'
      : recNorm.includes('mens')
      ? 'mensal'
      : recNorm.includes('anu')
      ? 'anual'
      : 'unica';

    const kindNorm = (rawKind || '').toLowerCase();
    const expenseType: 'fixa' | 'variavel' = kindNorm.includes('fix') ? 'fixa' : 'variavel';

    const payNorm = (rawPay || '').toLowerCase();
    const paymentMethod: Transaction['paymentMethod'] = payNorm.includes('pix')
      ? 'pix'
      : payNorm.includes('deb') || payNorm.includes('déb')
      ? 'debito'
      : payNorm.includes('dinheiro')
      ? 'dinheiro'
      : payNorm.includes('boleto')
      ? 'boleto'
      : payNorm.includes('transf')
      ? 'transferencia'
      : payNorm.includes('cred') || payNorm.includes('créd')
      ? 'cartao_credito'
      : 'pix';

    transactions.push({
      type,
      description,
      amountCents,
      category,
      date: isoDate,
      recurrence,
      notes: rawNotes || '',
      paymentMethod: type === 'expense' ? paymentMethod : undefined,
      expenseType: type === 'expense' ? expenseType : undefined,
    });
  }

  return { transactions, errors };
}

/**
 * Gera e baixa relatório financeiro formatado em PDF com resumo executivo, categorias e movimentações.
 */
export function exportFinancialReportPDF(
  data: UserFinancialData,
  months: string[],
  periodLabel: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Cabeçalho
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('FinanSmart — Relatório Financeiro', 14, 15);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Usuário: ${data.profile.name}  |  Período: ${periodLabel}  |  Gerado em: ${formatDateBR(todayISO())}`,
    14,
    24
  );

  // Consolidado do período
  const monthMetrics = months.map((m) => getMonthMetrics(data, m));
  const totalIncome = monthMetrics.reduce((s, m) => s + m.incomeCents, 0);
  const totalExpense = monthMetrics.reduce((s, m) => s + m.expenseCents, 0);
  const totalSaved = totalIncome - totalExpense;
  const available = getAvailableBalanceCents(data);
  const netWorth = getNetWorthCents(data);
  const investmentsCurrent = getTotalInvestmentsCurrentCents(data);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('1. Resumo Consolidado', 14, 44);

  autoTable(doc, {
    startY: 48,
    head: [['Indicador', 'Valor']],
    body: [
      ['Total de Receitas no Período', formatBRL(totalIncome)],
      ['Total de Despesas no Período', formatBRL(totalExpense)],
      ['Economia Líquida no Período', formatBRL(totalSaved)],
      ['Saldo Disponível Atual', formatBRL(available)],
      ['Reserva de Emergência', formatBRL(data.emergencyReserve.currentReserveCents)],
      ['Carteira de Investimentos (valor informado)', formatBRL(investmentsCurrent)],
      ['Patrimônio Acumulado Total', formatBRL(netWorth)],
    ],
    theme: 'striped',
    headStyles: { fillColor: [37, 99, 235] },
    styles: { fontSize: 9.5 },
  });

  // Gastos por categoria consolidados
  const catTotals = new Map<string, number>();
  for (const m of monthMetrics) {
    for (const c of m.byCategory) {
      catTotals.set(c.category, (catTotals.get(c.category) || 0) + c.amountCents);
    }
  }
  const catRows = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat, val]) => [
      cat,
      formatBRL(val),
      formatPercent(totalExpense > 0 ? (val / totalExpense) * 100 : 0),
    ]);

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 115;
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('2. Despesas por Categoria', 14, afterSummaryY + 12);

  autoTable(doc, {
    startY: afterSummaryY + 16,
    head: [['Categoria', 'Total Gasto', '% das Despesas']],
    body: catRows.length > 0 ? catRows : [['Sem despesas no período', 'R$ 0,00', '0%']],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9.5 },
  });

  // Comparativo Mensal
  const afterCatY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 175;
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('3. Comparativo Mensal', 14, afterCatY + 12);

  autoTable(doc, {
    startY: afterCatY + 16,
    head: [['Mês', 'Receitas', 'Despesas', 'Economia', 'Fixas', 'Variáveis']],
    body: monthMetrics.map((m) => [
      formatMonthLabel(m.month),
      formatBRL(m.incomeCents),
      formatBRL(m.expenseCents),
      formatBRL(m.savedCents),
      formatBRL(m.fixedExpenseCents),
      formatBRL(m.variableExpenseCents),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [16, 185, 129] },
    styles: { fontSize: 9 },
  });

  doc.save(`finansmart-relatorio-${todayISO()}.pdf`);
}
