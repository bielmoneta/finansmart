import React, { useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Upload,
  Pencil,
  Trash2,
  Copy,
  Repeat,
  ArrowUpCircle,
  ArrowDownCircle,
  Filter,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import {
  PAYMENT_METHOD_LABELS,
  RECURRENCE_LABELS,
  Transaction,
  TransactionType,
} from '@/types/finance';
import { formatBRL, sumCents } from '@/lib/money';
import { formatDateBR, formatMonthLabel } from '@/lib/date';
import { getTransactionsForMonth, MonthTransactionView } from '@/lib/analytics';
import { exportTransactionsCSV, MAX_CSV_BYTES, parseTransactionsCSV } from '@/lib/csvAndPdf';
import { logSecurityEvent } from '@/lib/securityLog';
import { Badge, Button, Card, EmptyState, Modal, Select } from '@/components/ui/Primitives';
import { TransactionModal } from '@/components/transactions/TransactionModal';

export const TransactionsPage: React.FC = () => {
  const {
    data,
    activeMonth,
    incomeCategories,
    expenseCategories,
    deleteTransaction,
    duplicateTransaction,
    addTransactionsBulk,
    showToast,
  } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Filtros
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState<'active_month' | 'all' | 'custom'>('active_month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'fixa' | 'variavel' | 'recorrente'>('all');

  // Importação CSV
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvPreview, setCsvPreview] = useState<{
    transactions: Omit<Transaction, 'id' | 'createdAt'>[];
    errors: string[];
  } | null>(null);

  const allCategories = useMemo(
    () => Array.from(new Set([...incomeCategories, ...expenseCategories])),
    [incomeCategories, expenseCategories]
  );

  const filtered = useMemo<MonthTransactionView[]>(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();

    const baseViews: MonthTransactionView[] =
      periodFilter === 'active_month'
        ? getTransactionsForMonth(data, activeMonth)
        : data.transactions.map((transaction) => ({
            transaction,
            effectiveDate: transaction.date,
            isProjectedRecurring: false,
          }));

    return baseViews
      .filter(({ transaction: t, effectiveDate }) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
        if (periodFilter === 'custom') {
          if (startDate && effectiveDate < startDate) return false;
          if (endDate && effectiveDate > endDate) return false;
        }
        if (kindFilter === 'fixa' && t.expenseType !== 'fixa') return false;
        if (kindFilter === 'variavel' && t.expenseType !== 'variavel') return false;
        if (kindFilter === 'recorrente' && t.recurrence === 'unica') return false;
        if (q) {
          const hay = `${t.description} ${t.category} ${t.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dateCmp = b.effectiveDate.localeCompare(a.effectiveDate);
        if (dateCmp !== 0) return dateCmp;
        return (b.transaction.createdAt || '').localeCompare(a.transaction.createdAt || '');
      });
  }, [
    data,
    search,
    typeFilter,
    categoryFilter,
    periodFilter,
    activeMonth,
    startDate,
    endDate,
    kindFilter,
  ]);

  const totals = useMemo(() => {
    const incomes = sumCents(
      filtered.filter((v) => v.transaction.type === 'income').map((v) => v.transaction.amountCents)
    );
    const expenses = sumCents(
      filtered
        .filter((v) => v.transaction.type === 'expense' && !v.transaction.isInvoicePayment)
        .map((v) => v.transaction.amountCents)
    );
    const recurringCount = filtered.filter((v) => v.transaction.recurrence !== 'unica').length;
    return { incomes, expenses, balance: incomes - expenses, recurringCount };
  }, [filtered]);

  if (!data) return null;

  const openCreate = (type: TransactionType) => {
    setEditingTx(null);
    setModalDefaultType(type);
    setModalOpen(true);
  };

  const openEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setModalOpen(true);
  };

  const handleFileCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const isAllowedType =
      file.name.toLowerCase().endsWith('.csv') ||
      file.type === 'text/csv' ||
      file.type === 'text/plain' ||
      file.type === 'application/vnd.ms-excel';
    if (!isAllowedType) {
      logSecurityEvent('import_rejected', { format: 'csv', reason: 'invalid_type' });
      showToast({
        type: 'error',
        title: 'Tipo de arquivo inválido',
        description: 'Envie apenas arquivos de texto no formato .csv.',
      });
      return;
    }

    if (file.size > MAX_CSV_BYTES) {
      logSecurityEvent('import_rejected', { format: 'csv', reason: 'oversized' });
      showToast({
        type: 'error',
        title: 'Arquivo muito grande',
        description: 'O arquivo CSV deve ter no máximo 2 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseTransactionsCSV(text);
      setCsvPreview(parsed);
    };
    reader.readAsText(file, 'utf-8');
  };

  const confirmImportCSV = () => {
    if (!csvPreview || csvPreview.transactions.length === 0) return;
    addTransactionsBulk(csvPreview.transactions);
    setCsvPreview(null);
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Ações */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Receitas e Despesas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gerencie, pesquise, duplique, importe e exporte todas as suas movimentações financeiras.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileCSV}
          />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Importar CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (filtered.length === 0) {
                showToast({ type: 'info', title: 'Nenhuma movimentação filtrada para exportar.' });
                return;
              }
              exportTransactionsCSV(
                filtered.map((v) => ({ ...v.transaction, date: v.effectiveDate }))
              );
              showToast({ type: 'success', title: 'Arquivo CSV exportado com sucesso!' });
            }}
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </Button>
          <Button variant="success" size="sm" onClick={() => openCreate('income')}>
            <Plus className="h-4 w-4" />
            Nova Receita
          </Button>
          <Button variant="danger" size="sm" onClick={() => openCreate('expense')}>
            <Plus className="h-4 w-4" />
            Nova Despesa
          </Button>
        </div>
      </div>

      {/* Resumo Filtrado */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Card padding="sm">
          <p className="text-xs font-medium text-slate-500">Receitas (filtro)</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatBRL(totals.incomes)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-slate-500">Despesas (filtro)</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-red-600 dark:text-red-400">
            {formatBRL(totals.expenses)}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-slate-500">Resultado Líquido</p>
          <p
            className={`mt-1 tabular-nums text-xl font-bold ${
              totals.balance >= 0
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatBRL(totals.balance, { showSign: true })}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-xs font-medium text-slate-500">Recorrentes no filtro</p>
          <p className="mt-1 tabular-nums text-xl font-bold text-slate-800 dark:text-slate-100">
            {totals.recurringCount}{' '}
            <span className="text-xs font-normal text-slate-400">de {filtered.length}</span>
          </p>
        </Card>
      </div>

      {/* Barra de Filtros */}
      <Card padding="sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Pesquisar por descrição, categoria ou observação..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'income' | 'expense')}>
            <option value="all">Todos os tipos</option>
            <option value="income">Somente receitas</option>
            <option value="expense">Somente despesas</option>
          </Select>

          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
            <option value="all">Todas as categorias</option>
            {allCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as 'active_month' | 'all' | 'custom')}
          >
            <option value="active_month">Mês ativo ({formatMonthLabel(activeMonth, true)})</option>
            <option value="all">Histórico completo</option>
            <option value="custom">Período personalizado</option>
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <Filter className="h-3.5 w-3.5" />
              Refinar:
            </span>
            {(
              [
                ['all', 'Todos'],
                ['fixa', 'Despesas Fixas'],
                ['variavel', 'Despesas Variáveis'],
                ['recorrente', 'Apenas Recorrentes'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setKindFilter(key)}
                className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  kindFilter === key
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {periodFilter === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              />
              <span>até</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          )}
        </div>
      </Card>

      {/* Tabela / Lista de Movimentações */}
      <Card padding="none">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<ArrowDownCircle className="h-5 w-5" />}
              title={
                data.transactions.length === 0
                  ? 'Nenhuma movimentação cadastrada.'
                  : 'Nenhuma movimentação encontrada para este filtro'
              }
              description={
                data.transactions.length === 0
                  ? 'Cadastre sua primeira receita ou despesa para começar a construir seu histórico financeiro real.'
                  : 'Ajuste os filtros acima ou cadastre um novo lançamento.'
              }
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {data.transactions.length > 0 && periodFilter === 'active_month' && (
                    <Button size="sm" variant="outline" onClick={() => setPeriodFilter('all')}>
                      Ver histórico completo ({data.transactions.length})
                    </Button>
                  )}
                  <Button size="sm" onClick={() => openCreate('expense')}>
                    <Plus className="h-4 w-4" />
                    Adicionar primeira movimentação
                  </Button>
                  <Button size="sm" variant="success" onClick={() => openCreate('income')}>
                    + Nova Receita
                  </Button>
                </div>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Detalhes</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map(({ transaction: tx, effectiveDate, isProjectedRecurring, originMonth }) => (
                  <tr
                    key={isProjectedRecurring ? `rec-${tx.id}-${activeMonth}` : tx.id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5 whitespace-nowrap tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {formatDateBR(effectiveDate)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        {tx.type === 'income' ? (
                          <ArrowUpCircle className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <ArrowDownCircle className="h-4 w-4 shrink-0 text-red-500" />
                        )}
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {tx.description}
                          </p>
                          {tx.notes && (
                            <p className="max-w-xs truncate text-xs text-slate-400">{tx.notes}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone={tx.type === 'income' ? 'success' : 'neutral'}>
                        {tx.category}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tx.isInvoicePayment && (
                          <Badge tone="purple">Pagamento de fatura</Badge>
                        )}
                        {tx.type === 'expense' && tx.expenseType && (
                          <Badge tone={tx.expenseType === 'fixa' ? 'info' : 'warning'}>
                            {tx.expenseType === 'fixa' ? 'Fixa' : 'Variável'}
                          </Badge>
                        )}
                        {tx.paymentMethod && (
                          <Badge tone="neutral">{PAYMENT_METHOD_LABELS[tx.paymentMethod]}</Badge>
                        )}
                        {tx.recurrence !== 'unica' && (
                          <Badge tone="info">
                            <Repeat className="h-3 w-3" />
                            {RECURRENCE_LABELS[tx.recurrence]}
                            {isProjectedRecurring && originMonth
                              ? ` (desde ${formatMonthLabel(originMonth, true)})`
                              : ''}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right whitespace-nowrap tabular-nums font-bold ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatBRL(tx.amountCents)}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(tx)}
                          title="Editar"
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateTransaction(tx.id)}
                          title="Duplicar lançamento"
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTransaction(tx.id)}
                          title="Excluir"
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Criar / Editar */}
      <TransactionModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingTx(null);
        }}
        editing={editingTx}
        defaultType={modalDefaultType}
      />

      {/* Modal Preview Importação CSV */}
      <Modal
        open={Boolean(csvPreview)}
        onClose={() => setCsvPreview(null)}
        title="Pré-visualização da Importação CSV"
        subtitle="Verifique os lançamentos encontrados antes de importar para sua conta."
        maxWidth="lg"
      >
        {csvPreview && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-3">
              <Badge tone="success">
                {csvPreview.transactions.length} lançamento(s) válido(s)
              </Badge>
              {csvPreview.errors.length > 0 && (
                <Badge tone="danger">{csvPreview.errors.length} linha(s) com erro</Badge>
              )}
            </div>

            {csvPreview.errors.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                {csvPreview.errors.map((err, i) => (
                  <p key={i}>• {err}</p>
                ))}
              </div>
            )}

            {csvPreview.transactions.length > 0 && (
              <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800">
                    <tr>
                      <th className="px-3 py-2">Data</th>
                      <th className="px-3 py-2">Tipo</th>
                      <th className="px-3 py-2">Descrição</th>
                      <th className="px-3 py-2">Categoria</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {csvPreview.transactions.slice(0, 20).map((t, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2">{formatDateBR(t.date)}</td>
                        <td className="px-3 py-2">{t.type === 'income' ? 'Receita' : 'Despesa'}</td>
                        <td className="px-3 py-2 font-medium">{t.description}</td>
                        <td className="px-3 py-2">{t.category}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatBRL(t.amountCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCsvPreview(null)}>
                Cancelar
              </Button>
              <Button
                disabled={csvPreview.transactions.length === 0}
                onClick={confirmImportCSV}
              >
                Importar {csvPreview.transactions.length} movimentações
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
