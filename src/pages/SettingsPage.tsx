import React, { useRef, useState } from 'react';
import {
  Save,
  Download,
  Upload,
  Sun,
  Moon,
  Plus,
  Trash2,
  RotateCcw,
  Shield,
  Bell,
  Database,
  LogOut,
  FileText,
  Lock,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { formatCentsForInput, parseBRLToCents } from '@/lib/money';
import { exportTransactionsCSV, triggerFileDownload } from '@/lib/csvAndPdf';
import {
  isSupabaseConfigured,
  MAX_BACKUP_JSON_BYTES,
  validateBackupJSON,
} from '@/services/storage';
import { logSecurityEvent } from '@/lib/securityLog';
import { todayISO } from '@/lib/date';
import { TransactionType } from '@/types/finance';
import { Badge, Button, Card, Input, Select } from '@/components/ui/Primitives';

export const SettingsPage: React.FC = () => {
  const {
    data,
    updateProfile,
    toggleTheme,
    addCustomCategory,
    deleteCustomCategory,
    restoreBackupData,
    resetAllRealData,
    logout,
    navigate,
    showToast,
  } = useFinance();

  const [name, setName] = useState(data?.profile.name || '');
  const [monthlyIncome, setMonthlyIncome] = useState(
    data ? formatCentsForInput(data.profile.monthlyIncomeCents) : ''
  );
  const [initialBalance, setInitialBalance] = useState(
    data ? formatCentsForInput(data.profile.initialBalanceCents) : ''
  );
  const [warningPct, setWarningPct] = useState(String(data?.profile.budgetAlertWarningPct || 70));
  const [criticalPct, setCriticalPct] = useState(String(data?.profile.budgetAlertCriticalPct || 90));
  const [objectivesText, setObjectivesText] = useState(
    (data?.profile.financialObjectives || []).join('\n')
  );

  // Nova categoria personalizada
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<TransactionType>('expense');
  const [newCatColor, setNewCatColor] = useState('#3B82F6');

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  if (!data) return null;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const warn = Math.max(30, Math.min(95, Number(warningPct) || 70));
    const crit = Math.max(warn + 5, Math.min(100, Number(criticalPct) || 90));

    updateProfile({
      name: name.trim() || data.profile.name,
      monthlyIncomeCents: Math.max(0, parseBRLToCents(monthlyIncome)),
      initialBalanceCents: parseBRLToCents(initialBalance),
      budgetAlertWarningPct: warn,
      budgetAlertCriticalPct: crit,
      financialObjectives: objectivesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    showToast({ type: 'success', title: 'Configurações de perfil salvas!' });
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCatName.trim().length < 2) return;
    addCustomCategory({
      name: newCatName.trim(),
      type: newCatType,
      color: newCatColor,
    });
    setNewCatName('');
  };

  const handleExportJSON = () => {
    const json = JSON.stringify(data, null, 2);
    triggerFileDownload(
      json,
      `finansmart-backup-${todayISO()}.json`,
      'application/json;charset=utf-8'
    );
    showToast({ type: 'success', title: 'Backup JSON completo exportado!' });
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isAllowedJson =
      file.name.toLowerCase().endsWith('.json') || file.type === 'application/json';
    if (!isAllowedJson) {
      logSecurityEvent('import_rejected', { format: 'json', reason: 'invalid_type' });
      showToast({
        type: 'error',
        title: 'Tipo de arquivo inválido',
        description: 'Envie apenas arquivos de backup no formato .json.',
      });
      return;
    }

    if (file.size > MAX_BACKUP_JSON_BYTES) {
      logSecurityEvent('import_rejected', { format: 'json', reason: 'oversized' });
      showToast({
        type: 'error',
        title: 'Arquivo muito grande',
        description: 'O arquivo de backup JSON deve ter no máximo 5 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const res = validateBackupJSON(String(reader.result || ''));
      if (!res.ok) {
        showToast({ type: 'error', title: 'Erro ao restaurar backup', description: res.error });
        return;
      }
      restoreBackupData(res.data);
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Perfil e Configurações
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Personalize sua conta, alertas de orçamento, categorias, tema e backups.
        </p>
      </div>

      {/* Perfil e Preferências Financeiras */}
      <Card>
        <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
          Dados Pessoais e Parâmetros Financeiros
        </h3>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nome do usuário"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input label="E-mail da conta" value={data.profile.email} disabled />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Renda mensal de referência (R$)"
              value={monthlyIncome}
              onChange={(e) => setMonthlyIncome(e.target.value)}
            />
            <Input
              label="Saldo inicial em conta (R$)"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
            />
            <Select label="Moeda" value={data.profile.currency} disabled>
              <option value="BRL">Real Brasileiro (R$ - BRL)</option>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Alerta amarelo de orçamento (%)"
              type="number"
              min={30}
              max={95}
              value={warningPct}
              onChange={(e) => setWarningPct(e.target.value)}
            />
            <Input
              label="Alerta crítico de orçamento (%)"
              type="number"
              min={50}
              max={100}
              value={criticalPct}
              onChange={(e) => setCriticalPct(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Seus objetivos financeiros (um por linha)
            </label>
            <textarea
              rows={3}
              value={objectivesText}
              onChange={(e) => setObjectivesText(e.target.value)}
              placeholder="Ex: Montar reserva de 6 meses&#10;Comprar notebook à vista"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit">
              <Save className="h-4 w-4" />
              Salvar perfil
            </Button>
          </div>
        </form>
      </Card>

      {/* Aparência e Notificações */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Tema da Interface</h3>
            {data.profile.theme === 'dark' ? (
              <Moon className="h-5 w-5 text-amber-400" />
            ) : (
              <Sun className="h-5 w-5 text-amber-500" />
            )}
          </div>
          <p className="mb-4 text-xs text-slate-500">
            Alterne entre o tema claro minimalista e o tema escuro confortável para uso noturno.
          </p>
          <Button variant="outline" onClick={toggleTheme} className="w-full">
            {data.profile.theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4" /> Mudar para Tema Claro
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" /> Mudar para Tema Escuro
              </>
            )}
          </Button>
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2">
            <Bell className="h-4 w-4 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Preferências de Alertas
            </h3>
          </div>
          <div className="space-y-2.5 text-sm">
            {(
              [
                ['budgetAlerts', 'Alertas de limite de orçamento (70% e 90%)'],
                ['invoiceDueAlerts', 'Lembretes de vencimento de faturas'],
                ['goalReminders', 'Acompanhamento mensal de metas'],
                ['savingsTips', 'Oportunidades no módulo Economize Mais'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-300">{label}</span>
                <input
                  type="checkbox"
                  checked={data.profile.notifications[key]}
                  onChange={(e) =>
                    updateProfile({
                      notifications: {
                        ...data.profile.notifications,
                        [key]: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
            ))}
          </div>
        </Card>
      </div>

      {/* Categorias Personalizadas */}
      <Card>
        <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
          Categorias Personalizadas
        </h3>
        <p className="mb-4 text-xs text-slate-500">
          Adicione categorias próprias além das padrões do sistema.
        </p>

        <form onSubmit={handleAddCategory} className="mb-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1">
            <Input
              label="Nome da categoria"
              placeholder="Ex: Pets, Viagens, Dividendos"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
          </div>
          <div className="w-36">
            <Select
              label="Tipo"
              value={newCatType}
              onChange={(e) => setNewCatType(e.target.value as TransactionType)}
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Cor
            </label>
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              className="h-10 w-12 cursor-pointer rounded-xl border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <Button type="submit">
            <Plus className="h-4 w-4" />
            Adicionar
          </Button>
        </form>

        {data.customCategories.length === 0 ? (
          <p className="text-xs text-slate-400">Nenhuma categoria personalizada criada ainda.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.customCategories.map((cat) => (
              <div
                key={cat.id}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                <span className="font-semibold">{cat.name}</span>
                <span className="text-slate-400">
                  ({cat.type === 'income' ? 'Receita' : 'Despesa'})
                </span>
                <button
                  type="button"
                  onClick={() => deleteCustomCategory(cat.id)}
                  className="cursor-pointer text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Exportação, Backup e Restauração */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-blue-600" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Exportação, Backup e Arquitetura de Dados
              </h3>
              <p className="text-xs text-slate-500">
                {isSupabaseConfigured()
                  ? 'Seus dados são armazenados com isolamento por conta (RLS) no PostgreSQL do Supabase, sem espelhamento financeiro em localStorage.'
                  : 'Modo local isolado por usuário no navegador, pronto para sincronização com Supabase (PostgreSQL + RLS).'}
              </p>
            </div>
          </div>
          <Badge tone={isSupabaseConfigured() ? 'success' : 'info'}>
            <Shield className="h-3 w-3" />
            {isSupabaseConfigured() ? 'Supabase Conectado' : 'Armazenamento Local Isolado'}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" size="sm" onClick={handleExportJSON}>
            <Download className="h-4 w-4" />
            Fazer Backup Completo (JSON)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              exportTransactionsCSV(data.transactions, `finansmart-completo-${todayISO()}.csv`);
              showToast({ type: 'success', title: 'CSV completo exportado!' });
            }}
          >
            <Download className="h-4 w-4" />
            Exportar Movimentações (CSV)
          </Button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportBackup}
          />
          <Button variant="outline" size="sm" onClick={() => backupInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Restaurar Backup (JSON)
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => updateProfile({ onboardingCompleted: false })}
          >
            <RotateCcw className="h-4 w-4" />
            Assistente de Configuração Inicial
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                if (
                  window.confirm(
                    'Tem certeza que deseja zerar todos os lançamentos, metas e ativos desta conta? Recomendamos fazer um backup JSON antes.'
                  )
                ) {
                  resetAllRealData();
                }
              }}
            >
              <Trash2 className="h-4 w-4" />
              Zerar dados da conta
            </Button>
          </div>

          <Button variant="outline" size="sm" onClick={logout}>
            <LogOut className="h-4 w-4" />
            Sair da conta
          </Button>
        </div>
      </Card>

      {/* Privacidade e Direitos do Titular (LGPD) */}
      <Card>
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-5 w-5 text-emerald-600" />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Privacidade, Minimização de Dados e LGPD
            </h3>
            <p className="text-xs text-slate-500">
              Transparência sobre os dados armazenados e seus direitos como titular.
            </p>
          </div>
        </div>
        <ul className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          <li>
            <strong>Minimização:</strong> armazenamos apenas nome, e-mail da conta e os registros
            financeiros que você lança manualmente. Não coletamos CPF, senhas bancárias, CVV ou
            números completos de cartões.
          </li>
          <li>
            <strong>Portabilidade e acesso:</strong> você pode exportar todos os seus dados a
            qualquer momento em JSON ou CSV na seção acima.
          </li>
          <li>
            <strong>Exclusão de registros e conta:</strong> o botão &ldquo;Zerar dados da
            conta&rdquo; remove seus lançamentos financeiros; para exclusão definitiva da conta de
            autenticação, consulte o procedimento documentado na Política de Privacidade.
          </li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/privacidade')}>
            <FileText className="h-3.5 w-3.5" />
            Política de Privacidade
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/termos')}>
            <FileText className="h-3.5 w-3.5" />
            Termos de Uso
          </Button>
        </div>
      </Card>
    </div>
  );
};
