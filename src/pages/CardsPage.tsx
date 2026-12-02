import React, { useMemo, useState } from 'react';
import {
  CreditCard as CreditCardIcon,
  Plus,
  ShoppingBag,
  Pencil,
  Trash2,
  CheckCircle2,
  RotateCcw,
  Calendar,
  Info,
  Wallet,
  Ban,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { CreditCard, CreditCardStatus, InvoiceStatus } from '@/types/finance';
import { useFinance } from '@/context/FinanceContext';
import {
  getCardInvoiceSummary,
  getCardLimitBreakdown,
  getNormalizedInvoicePayments,
} from '@/lib/analytics';
import {
  computeInvoiceCycleDates,
  formatDateBR,
  formatMonthLabel,
  resolveFirstInvoiceMonth,
  shiftMonthKey,
  todayISO,
} from '@/lib/date';
import {
  formatBRL,
  formatCentsForInput,
  formatPercent,
  fromCents,
  parseBRLToCents,
  percentage,
  splitInstallmentsCents,
  sumCents,
} from '@/lib/money';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  ProgressBar,
  Select,
} from '@/components/ui/Primitives';

const CARD_COLORS = [
  { label: 'Roxo', hex: '#7C3AED' },
  { label: 'Laranja', hex: '#EA580C' },
  { label: 'Grafite', hex: '#1E293B' },
  { label: 'Azul', hex: '#2563EB' },
  { label: 'Esmeralda', hex: '#059669' },
  { label: 'Carmesim', hex: '#DC2626' },
];

const INVOICE_STATUS_META: Record<
  InvoiceStatus,
  { label: string; tone: 'success' | 'danger' | 'warning' | 'info' | 'purple' | 'neutral' }
> = {
  aberta: { label: 'ABERTA', tone: 'info' },
  fechada: { label: 'FECHADA • PENDENTE', tone: 'warning' },
  parcialmente_paga: { label: 'PARCIALMENTE PAGA', tone: 'purple' },
  paga: { label: 'PAGA', tone: 'success' },
  atrasada: { label: 'ATRASADA', tone: 'danger' },
  futura: { label: 'FUTURA', tone: 'neutral' },
};

/**
 * Detecta sequências numéricas semelhantes a números completos de cartão (13 a 19 dígitos)
 * para evitar que o usuário armazene dados bancários sensíveis em campos de apelido/observação.
 */
function containsSensitiveCardNumber(text: string): boolean {
  const compact = String(text || '').replace(/[\s-]/g, '');
  return /\d{13,19}/.test(compact);
}

export const CardsPage: React.FC = () => {
  const {
    data,
    activeMonth,
    expenseCategories,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    addCardPurchase,
    cancelCardPurchase,
    registerInvoicePayment,
    reverseInvoicePayment,
  } = useFinance();

  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);

  // Modal de pagamento de fatura (integral ou parcial)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payDateInput, setPayDateInput] = useState(todayISO());
  const [paySourceAccount, setPaySourceAccount] = useState('Conta corrente / Carteira');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');

  // Form Criar / Editar Cartão
  const [cardName, setCardName] = useState('');
  const [cardInstitution, setCardInstitution] = useState('');
  const [cardBrand, setCardBrand] = useState('Mastercard');
  const [cardColor, setCardColor] = useState('#7C3AED');
  const [cardLimit, setCardLimit] = useState('');
  const [closingDay, setClosingDay] = useState('25');
  const [dueDay, setDueDay] = useState('10');
  const [defaultPaymentAccount, setDefaultPaymentAccount] = useState('Conta corrente / Carteira');
  const [cardStatus, setCardStatus] = useState<CreditCardStatus>('ativo');
  const [cardError, setCardError] = useState('');

  // Form Nova Compra
  const [purchaseCardId, setPurchaseCardId] = useState('');
  const [purchaseDesc, setPurchaseDesc] = useState('');
  const [purchaseCategory, setPurchaseCategory] = useState('Compras pessoais');
  const [purchaseTotal, setPurchaseTotal] = useState('');
  const [purchaseInstallments, setPurchaseInstallments] = useState('1');
  const [purchaseDate, setPurchaseDate] = useState(todayISO());
  const [purchaseNotes, setPurchaseNotes] = useState('');
  const [purchaseError, setPurchaseError] = useState('');

  const cards = data?.creditCards || [];
  const activeCards = useMemo(
    () => cards.filter((c) => (c.status || 'ativo') === 'ativo'),
    [cards]
  );

  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  // Próximas 6 faturas (compromissos futuros por mês de referência)
  const upcomingMonths = useMemo(
    () => Array.from({ length: 6 }, (_, i) => shiftMonthKey(activeMonth, i)),
    [activeMonth]
  );

  const upcomingTotalChart = useMemo(() => {
    if (!data) return [];
    return upcomingMonths.map((m) => {
      const totalCents = sumCents(
        data.creditCards.map((c) => getCardInvoiceSummary(data, c, m).totalCents)
      );
      const remainingCents = sumCents(
        data.creditCards.map((c) => getCardInvoiceSummary(data, c, m).remainingCents)
      );
      return {
        month: m,
        label: formatMonthLabel(m, true),
        total: fromCents(totalCents),
        totalCents,
        remainingCents,
      };
    });
  }, [data, upcomingMonths]);

  if (!data) return null;

  const activeInvoice = activeCard ? getCardInvoiceSummary(data, activeCard, activeMonth) : null;
  const activeLimitInfo = activeCard
    ? getCardLimitBreakdown(data, activeCard, activeMonth)
    : null;

  const openCreateCardModal = () => {
    setEditingCard(null);
    setCardName('');
    setCardInstitution('');
    setCardBrand('Mastercard');
    setCardColor('#7C3AED');
    setCardLimit('');
    setClosingDay('25');
    setDueDay('10');
    setDefaultPaymentAccount('Conta corrente / Carteira');
    setCardStatus('ativo');
    setCardError('');
    setCardModalOpen(true);
  };

  const openEditCardModal = (card: CreditCard) => {
    setEditingCard(card);
    setCardName(card.name);
    setCardInstitution(card.institution || '');
    setCardBrand(card.brand);
    setCardColor(card.color);
    setCardLimit(formatCentsForInput(card.limitCents));
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
    setDefaultPaymentAccount(card.defaultPaymentAccount || 'Conta corrente / Carteira');
    setCardStatus(card.status || 'ativo');
    setCardError('');
    setCardModalOpen(true);
  };

  const closeCardModal = () => {
    setCardModalOpen(false);
    setEditingCard(null);
    setCardError('');
  };

  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    setCardError('');
    const limitCents = parseBRLToCents(cardLimit);
    const closeNum = Number(closingDay);
    const dueNum = Number(dueDay);

    if (cardName.trim().length < 2 || cardName.trim().length > 60) {
      setCardError('Informe o nome do cartão (entre 2 e 60 caracteres).');
      return;
    }
    if (containsSensitiveCardNumber(cardName) || containsSensitiveCardNumber(cardInstitution)) {
      setCardError(
        'Por segurança, não informe o número completo do cartão. Use apenas um apelido (ex: Nubank, Inter).'
      );
      return;
    }
    if (limitCents <= 0) {
      setCardError('Informe um limite total válido maior que R$ 0,00.');
      return;
    }
    if (
      !Number.isInteger(closeNum) ||
      !Number.isInteger(dueNum) ||
      closeNum < 1 ||
      closeNum > 31 ||
      dueNum < 1 ||
      dueNum > 31
    ) {
      setCardError('Os dias de fechamento e vencimento devem ser números inteiros entre 1 e 31.');
      return;
    }

    const payload: Omit<CreditCard, 'id'> = {
      name: cardName.trim(),
      institution: cardInstitution.trim().slice(0, 60) || undefined,
      brand: cardBrand,
      color: cardColor,
      limitCents,
      closingDay: closeNum,
      dueDay: dueNum,
      defaultPaymentAccount: defaultPaymentAccount.trim().slice(0, 60) || 'Conta corrente / Carteira',
      status: cardStatus,
    };

    if (editingCard) {
      updateCreditCard(editingCard.id, payload);
    } else {
      addCreditCard(payload);
    }

    closeCardModal();
    setCardName('');
    setCardInstitution('');
    setCardLimit('');
  };

  const handleOpenPurchaseModal = () => {
    const preferredCard =
      (activeCard && (activeCard.status || 'ativo') === 'ativo' ? activeCard : activeCards[0]) ||
      null;
    setPurchaseCardId(preferredCard?.id || '');
    setPurchaseDesc('');
    setPurchaseCategory(expenseCategories[0] || 'Compras pessoais');
    setPurchaseTotal('');
    setPurchaseInstallments('1');
    setPurchaseDate(todayISO());
    setPurchaseNotes('');
    setPurchaseError('');
    setPurchaseModalOpen(true);
  };

  const handleSavePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    setPurchaseError('');
    const card = activeCards.find((c) => c.id === purchaseCardId);
    if (!card) {
      setPurchaseError('Selecione um cartão ativo.');
      return;
    }
    const totalCents = parseBRLToCents(purchaseTotal);
    const inst = Math.max(1, Math.min(48, Math.floor(Number(purchaseInstallments) || 1)));
    if (purchaseDesc.trim().length < 2) {
      setPurchaseError('Informe a descrição da compra.');
      return;
    }
    if (containsSensitiveCardNumber(purchaseDesc) || containsSensitiveCardNumber(purchaseNotes)) {
      setPurchaseError(
        'Por segurança, não insira números completos de cartão, CVV ou credenciais bancárias.'
      );
      return;
    }
    if (totalCents <= 0) {
      setPurchaseError('Informe um valor total maior que R$ 0,00.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      setPurchaseError('Informe uma data de compra válida.');
      return;
    }

    const firstInvoiceMonth = resolveFirstInvoiceMonth(purchaseDate, card.closingDay);
    addCardPurchase({
      cardId: card.id,
      description: purchaseDesc.trim(),
      category: purchaseCategory,
      totalCents,
      installments: inst,
      purchaseDate,
      firstInvoiceMonth,
      notes: purchaseNotes.trim(),
      status: 'ativa',
    });
    setPurchaseModalOpen(false);
  };

  const handleOpenPaymentModal = () => {
    if (!activeCard || !activeInvoice) return;
    setPayAmountInput(formatCentsForInput(activeInvoice.remainingCents));
    setPayDateInput(todayISO());
    setPaySourceAccount(activeCard.defaultPaymentAccount || 'Conta corrente / Carteira');
    setPayNotes('');
    setPayError('');
    setPaymentModalOpen(true);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCard || !activeInvoice) return;
    setPayError('');

    const amountCents = parseBRLToCents(payAmountInput);
    const res = registerInvoicePayment({
      cardId: activeCard.id,
      referenceMonth: activeInvoice.month,
      amountCents,
      paidDate: payDateInput,
      sourceAccount: paySourceAccount,
      notes: payNotes,
    });

    if (!res.ok) {
      setPayError(res.error);
      return;
    }
    setPaymentModalOpen(false);
  };

  // Preview de ciclo no modal de criação/edição de cartão
  const previewCycle = (() => {
    const cNum = Number(closingDay);
    const dNum = Number(dueDay);
    if (!Number.isInteger(cNum) || !Number.isInteger(dNum) || cNum < 1 || cNum > 31 || dNum < 1 || dNum > 31) {
      return null;
    }
    return computeInvoiceCycleDates(activeMonth, cNum, dNum);
  })();

  // Preview de alocação e parcelas no modal de compra
  const purchasePreview = (() => {
    const card = activeCards.find((c) => c.id === purchaseCardId);
    const totalCents = parseBRLToCents(purchaseTotal);
    const inst = Math.max(1, Math.min(48, Math.floor(Number(purchaseInstallments) || 1)));
    if (!card || totalCents <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) return null;
    const firstMonth = resolveFirstInvoiceMonth(purchaseDate, card.closingDay);
    const cycle = computeInvoiceCycleDates(firstMonth, card.closingDay, card.dueDay);
    const parts = splitInstallmentsCents(totalCents, inst);
    return {
      firstMonth,
      closingDate: cycle.closingDate,
      dueDate: cycle.dueDate,
      inst,
      firstPartCents: parts[0],
      lastPartCents: parts[parts.length - 1],
      hasRemainderOnLast: parts[0] !== parts[parts.length - 1],
    };
  })();

  const allPaymentsHistory = getNormalizedInvoicePayments(data);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Cartões de Crédito, Ciclos e Faturas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Faturas organizadas por ciclo de fechamento e vencimento real, com pagamentos integrais
            ou parciais e zero duplicidade de despesas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={openCreateCardModal}>
            <Plus className="h-4 w-4" />
            Novo Cartão
          </Button>
          {activeCards.length > 0 && (
            <Button size="sm" onClick={handleOpenPurchaseModal}>
              <ShoppingBag className="h-4 w-4" />
              Lançar Compra no Cartão
            </Button>
          )}
        </div>
      </div>

      {/* Explicação anti-duplicidade e ciclos */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p>
          <strong>Sem duplicidade e registro manual seguro:</strong> as compras no cartão já entram
          como despesa de consumo na categoria correta. O pagamento da fatura (integral ou parcial,
          inclusive no mês seguinte ao fechamento) reduz o saldo em conta e libera proporcionalmente
          o limite disponível <strong>sem somar a despesa duas vezes</strong>. Nunca informe número
          completo, CVV ou senha bancária.
        </p>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          icon={<CreditCardIcon className="h-6 w-6" />}
          title="Nenhum cartão cadastrado"
          description="Cadastre seus cartões de crédito com limite, dia de fechamento e dia de vencimento para controlar faturas, parcelas futuras e pagamentos parciais ou integrais."
          action={
            <Button size="sm" onClick={openCreateCardModal}>
              <Plus className="h-4 w-4" />
              Cadastrar primeiro cartão
            </Button>
          }
        />
      ) : (
        <>
          {/* Cards Visuais dos Cartões */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {cards.map((card) => {
              const limitInfo = getCardLimitBreakdown(data, card, activeMonth);
              const usedPct = percentage(limitInfo.usedLimitCents, card.limitCents);
              const invoiceThisMonth = getCardInvoiceSummary(data, card, activeMonth);
              const isSelected = activeCard?.id === card.id;
              const isInactive = (card.status || 'ativo') === 'inativo';

              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  className={`cursor-pointer rounded-2xl border p-5 transition-all ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-slate-900'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  } ${isInactive ? 'opacity-75' : ''}`}
                >
                  <div
                    className="mb-4 flex items-start justify-between rounded-xl p-4 text-white shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${card.color}, #0f172a)`,
                    }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[11px] font-medium tracking-wider uppercase opacity-80">
                          {card.brand}
                          {card.institution ? ` • ${card.institution}` : ''}
                        </p>
                        {isInactive && (
                          <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                            Inativo
                          </span>
                        )}
                      </div>
                      <h3 className="mt-0.5 truncate text-base font-bold">{card.name}</h3>
                      <p className="mt-2 text-xs opacity-85">
                        Fecha dia {card.closingDay} • Vence dia {card.dueDay}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditCardModal(card);
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/15 hover:text-white"
                        title="Editar cartão"
                        aria-label={`Editar cartão ${card.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (
                            window.confirm(
                              `Deseja remover o cartão "${card.name}"? Para manter o histórico de faturas e parcelas, você pode apenas marcá-lo como Inativo em Editar.`
                            )
                          ) {
                            deleteCreditCard(card.id);
                          }
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/15 hover:text-white"
                        title="Remover cartão"
                        aria-label={`Remover cartão ${card.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        Limite comprometido ({formatPercent(usedPct, 0)})
                      </span>
                      <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatBRL(limitInfo.usedLimitCents)} / {formatBRL(card.limitCents)}
                      </span>
                    </div>
                    <ProgressBar percent={usedPct} tone="auto" height="sm" />
                    <div className="grid grid-cols-3 gap-2 pt-2 text-xs">
                      <div>
                        <p className="text-[11px] text-slate-400">Disponível</p>
                        <p className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                          {formatBRL(limitInfo.availableLimitCents)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-400">
                          Ref. {formatMonthLabel(activeMonth, true)}
                        </p>
                        <p className="tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatBRL(invoiceThisMonth.remainingCents)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-slate-400">Parcelas futuras</p>
                        <p className="tabular-nums font-bold text-violet-600 dark:text-violet-400">
                          {formatBRL(limitInfo.futureInstallmentsCents)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Fatura do Cartão Selecionado + Compromissos Futuros */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {activeCard && activeInvoice && activeLimitInfo && (
              <Card className="lg:col-span-2">
                {/* Cabeçalho da Fatura (Formato explícito da Seção 12) */}
                <div className="mb-4 space-y-4 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          Fatura de {formatMonthLabel(activeMonth)} — {activeCard.name}
                        </h3>
                        <Badge tone={INVOICE_STATUS_META[activeInvoice.status].tone}>
                          {INVOICE_STATUS_META[activeInvoice.status].label}
                        </Badge>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-violet-500" />
                          Fechamento: <strong className="text-slate-700 dark:text-slate-200">{formatDateBR(activeInvoice.closingDate)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-amber-500" />
                          Vencimento: <strong className="text-slate-700 dark:text-slate-200">{formatDateBR(activeInvoice.dueDate)}</strong>
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditCardModal(activeCard)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar cartão
                      </Button>
                      {activeInvoice.remainingCents > 0 && (
                        <Button size="sm" variant="success" onClick={handleOpenPaymentModal}>
                          <CheckCircle2 className="h-4 w-4" />
                          Registrar pagamento
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Resumo Numérico Claro: Total / Pago / Em Aberto */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <p className="text-[11px] font-semibold text-slate-500">Total da fatura</p>
                      <p className="mt-0.5 tabular-nums text-lg font-extrabold text-slate-900 dark:text-white">
                        {formatBRL(activeInvoice.totalCents)}
                      </p>
                      {activeInvoice.chargesCents > 0 && (
                        <p className="text-[11px] text-slate-400">
                          Inclui {formatBRL(activeInvoice.chargesCents)} de encargos
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900/40 dark:bg-emerald-950/20">
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Total pago
                      </p>
                      <p className="mt-0.5 tabular-nums text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatBRL(activeInvoice.paidCents)}
                      </p>
                      <p className="text-[11px] text-emerald-700/75 dark:text-emerald-300/75">
                        {activeInvoice.activePayments.length} pagamento(s) ativo(s)
                      </p>
                    </div>

                    <div
                      className={`rounded-xl border p-3 ${
                        activeInvoice.status === 'atrasada'
                          ? 'border-red-200 bg-red-50/70 dark:border-red-900/50 dark:bg-red-950/30'
                          : 'border-blue-200/70 bg-blue-50/60 dark:border-blue-900/40 dark:bg-blue-950/20'
                      }`}
                    >
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Saldo em aberto
                      </p>
                      <p
                        className={`mt-0.5 tabular-nums text-lg font-extrabold ${
                          activeInvoice.status === 'atrasada'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {formatBRL(activeInvoice.remainingCents)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {activeInvoice.remainingCents === 0 && activeInvoice.totalCents > 0
                          ? 'Fatura quitada integralmente'
                          : activeInvoice.status === 'atrasada'
                          ? `Venceu em ${formatDateBR(activeInvoice.dueDate)}`
                          : `Vence em ${formatDateBR(activeInvoice.dueDate)}`}
                      </p>
                    </div>
                  </div>

                  {activeInvoice.overpaidCents > 0 && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        Há um crédito de <strong>{formatBRL(activeInvoice.overpaidCents)}</strong>{' '}
                        nesta fatura (ex.: estorno realizado após pagamento). Você pode estornar o
                        pagamento excedente abaixo se desejar.
                      </span>
                    </div>
                  )}
                </div>

                {/* Lista de Compras e Parcelas */}
                {activeInvoice.items.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">
                    Nenhuma compra ou parcela ativa na fatura de referência{' '}
                    {formatMonthLabel(activeMonth)}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeInvoice.items.map((item) => (
                      <div
                        key={`${item.purchaseId}-${item.installmentNumber}`}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                              {item.description}
                            </p>
                            <Badge tone="info">
                              Parcela {item.installmentNumber}/{item.totalInstallments}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500">
                            {item.category} • Compra em {formatDateBR(item.purchaseDate)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatBRL(item.amountCents)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Deseja estornar/cancelar a compra "${item.description}" (todas as parcelas)? O registro será preservado no histórico como estornado e o limite será liberado.`
                                )
                              ) {
                                cancelCardPurchase(item.purchaseId, 'estornada', 'Estorno manual');
                              }
                            }}
                            title="Estornar / cancelar compra (preserva histórico)"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-slate-800"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Compras Estornadas / Canceladas (Histórico Preservado) */}
                {activeInvoice.cancelledItems.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <p className="mb-2 text-xs font-semibold text-slate-500">
                      Compras Estornadas / Canceladas nesta fatura (não somadas ao total)
                    </p>
                    <div className="space-y-1.5">
                      {activeInvoice.cancelledItems.map((item) => (
                        <div
                          key={`cancelled-${item.purchaseId}-${item.installmentNumber}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/70 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/40"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="line-through">{item.description}</span>
                            <Badge tone="neutral">
                              {item.purchaseStatus === 'estornada' ? 'Estornada' : 'Cancelada'}
                            </Badge>
                            <span>
                              Parcela {item.installmentNumber}/{item.totalInstallments}
                            </span>
                          </div>
                          <span className="tabular-nums line-through">
                            {formatBRL(item.amountCents)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Pagamentos Registrados nesta Fatura */}
                {activeInvoice.payments.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <h4 className="mb-2 text-xs font-bold tracking-wide text-slate-600 uppercase dark:text-slate-300">
                      Pagamentos aplicados a esta fatura
                    </h4>
                    <div className="space-y-2">
                      {activeInvoice.payments.map((p) => (
                        <div
                          key={p.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                            p.reversedAt
                              ? 'border-slate-200 bg-slate-50/50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40'
                              : 'border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/40 dark:bg-emerald-950/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-semibold ${
                                  p.reversedAt
                                    ? 'line-through'
                                    : 'text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                Pago em {formatDateBR(p.paidDate)}
                              </span>
                              {p.sourceAccount && <Badge tone="neutral">{p.sourceAccount}</Badge>}
                              {p.reversedAt && <Badge tone="danger">Estornado</Badge>}
                            </div>
                            {p.notes && <p className="mt-0.5 text-[11px] text-slate-500">{p.notes}</p>}
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`tabular-nums font-bold ${
                                p.reversedAt
                                  ? 'line-through'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {formatBRL(p.amountCents)}
                            </span>
                            {!p.reversedAt && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => reverseInvoicePayment(p.id, 'Estorno manual')}
                              >
                                <RotateCcw className="h-3 w-3" />
                                Estornar
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            )}

            {/* Compromissos Futuros + Detalhamento de Limite */}
            <div className="space-y-6">
              {activeCard && activeLimitInfo && (
                <Card>
                  <div className="mb-3 flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-violet-600" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Detalhamento do Limite — {activeCard.name}
                    </h3>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Limite total</span>
                      <span className="tabular-nums font-bold">{formatBRL(activeLimitInfo.limitCents)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Fatura ref. {formatMonthLabel(activeMonth, true)}</span>
                      <span className="tabular-nums font-semibold">
                        {formatBRL(activeLimitInfo.currentInvoiceRemainingCents)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Parcelas futuras comprometidas</span>
                      <span className="tabular-nums font-semibold text-violet-600 dark:text-violet-400">
                        {formatBRL(activeLimitInfo.futureInstallmentsCents)}
                      </span>
                    </div>
                    {activeLimitInfo.previousOpenCents > 0 && (
                      <div className="flex justify-between">
                        <span className="text-red-600 dark:text-red-400">Faturas anteriores em aberto</span>
                        <span className="tabular-nums font-bold text-red-600 dark:text-red-400">
                          {formatBRL(activeLimitInfo.previousOpenCents)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Limite disponível real
                      </span>
                      <span className="tabular-nums font-extrabold text-emerald-600 dark:text-emerald-400">
                        {formatBRL(activeLimitInfo.availableLimitCents)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                    Política de limite: compras parceladas comprometem o total das parcelas em
                    aberto; pagamentos parciais ou integrais liberam imediatamente o valor
                    efetivamente pago.
                  </p>
                </Card>
              )}

              <Card>
                <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
                  Próximas Faturas (Todos os Cartões)
                </h3>
                <p className="mb-4 text-xs text-slate-500">
                  Parcelas alocadas por mês de referência nos próximos 6 meses
                </p>

                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={upcomingTotalChart}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `R$${v}`} />
                      <Tooltip
                        formatter={(value: number) => formatBRL(Math.round(value * 100))}
                        contentStyle={{
                          backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar
                        dataKey="total"
                        name="Faturas previstas"
                        fill="#7C3AED"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {upcomingTotalChart.map((row) => (
                    <div key={row.month} className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        Ref. {formatMonthLabel(row.month)}
                      </span>
                      <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatBRL(row.totalCents)}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>

          {/* Histórico Geral de Pagamentos de Faturas */}
          {allPaymentsHistory.length > 0 && (
            <Card>
              <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
                Histórico de Pagamentos de Faturas
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {allPaymentsHistory.map((p) => {
                  const card = cards.find((c) => c.id === p.cardId);
                  return (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className={`font-semibold ${
                              p.reversedAt
                                ? 'text-slate-400 line-through'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {card?.name || 'Cartão'} — Fatura ref. {formatMonthLabel(p.referenceMonth)}
                          </p>
                          {p.reversedAt && <Badge tone="danger">Estornado</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          Pago em {formatDateBR(p.paidDate)}
                          {p.sourceAccount ? ` • ${p.sourceAccount}` : ''}
                          {p.notes ? ` • ${p.notes}` : ''}
                        </p>
                      </div>
                      <Badge tone={p.reversedAt ? 'neutral' : 'success'}>
                        {formatBRL(p.amountCents)}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      )}

      {/* Modal Criar / Editar Cartão */}
      <Modal
        open={cardModalOpen}
        onClose={closeCardModal}
        title={editingCard ? 'Editar Cartão de Crédito' : 'Cadastrar Cartão de Crédito'}
        subtitle={
          editingCard
            ? 'Altere identificação, instituição, limite, status ou dias de fechamento e vencimento.'
            : 'Configure fechamento e vencimento separadamente. Faturas de dezembro podem vencer em janeiro.'
        }
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nome / Apelido do cartão"
              placeholder="Ex: Nubank, Inter, Itaú Black"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              maxLength={60}
              required
            />
            <Input
              label="Instituição financeira (opcional)"
              placeholder="Ex: Nu Pagamentos, Banco Itaú"
              value={cardInstitution}
              onChange={(e) => setCardInstitution(e.target.value)}
              maxLength={60}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Bandeira"
              value={cardBrand}
              onChange={(e) => setCardBrand(e.target.value)}
            >
              <option value="Mastercard">Mastercard</option>
              <option value="Visa">Visa</option>
              <option value="Elo">Elo</option>
              <option value="Amex">American Express</option>
              <option value="Outro">Outra</option>
            </Select>
            <Input
              label="Limite total (R$)"
              placeholder="5.000,00"
              value={cardLimit}
              onChange={(e) => setCardLimit(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Dia de fechamento da fatura"
              type="number"
              min={1}
              max={31}
              step={1}
              value={closingDay}
              onChange={(e) => setClosingDay(e.target.value)}
              required
            />
            <Input
              label="Dia de vencimento da fatura"
              type="number"
              min={1}
              max={31}
              step={1}
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              required
            />
          </div>

          {previewCycle && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <strong>Simulação de ciclo ({formatMonthLabel(activeMonth)}):</strong> fecha em{' '}
              <strong>{formatDateBR(previewCycle.closingDate)}</strong> e vence em{' '}
              <strong>{formatDateBR(previewCycle.dueDate)}</strong>. Compras feitas no dia do
              fechamento ou depois entram na fatura do mês seguinte.
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Conta padrão para pagamento"
              placeholder="Conta corrente / Carteira"
              value={defaultPaymentAccount}
              onChange={(e) => setDefaultPaymentAccount(e.target.value)}
              maxLength={60}
            />
            <Select
              label="Status do cartão"
              value={cardStatus}
              onChange={(e) => setCardStatus(e.target.value as CreditCardStatus)}
            >
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo (preserva histórico)</option>
            </Select>
          </div>

          {editingCard && (
            <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <p>
                <strong>Histórico protegido:</strong> alterações de fechamento ou vencimento valem
                apenas para ciclos futuros ainda abertos. Faturas já fechadas, pagas ou históricas
                mantêm suas datas originais intactas.
              </p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Cor do cartão
            </label>
            <div className="flex flex-wrap gap-2">
              {CARD_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => setCardColor(c.hex)}
                  className={`h-8 w-8 cursor-pointer rounded-full border-2 transition-transform ${
                    cardColor === c.hex
                      ? 'scale-110 border-slate-900 dark:border-white'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.label}
                />
              ))}
            </div>
          </div>

          {cardError && <p className="text-xs font-medium text-red-600">{cardError}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeCardModal}>
              Cancelar
            </Button>
            <Button type="submit">
              {editingCard ? 'Salvar alterações' : 'Cadastrar cartão'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Nova Compra no Cartão */}
      <Modal
        open={purchaseModalOpen}
        onClose={() => setPurchaseModalOpen(false)}
        title="Registrar Compra no Cartão"
        subtitle="Alocação automática por ciclo de fechamento e divisão exata em centavos (ajuste na última parcela)."
      >
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <Select
            label="Cartão ativo"
            value={purchaseCardId}
            onChange={(e) => setPurchaseCardId(e.target.value)}
          >
            {activeCards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (Fecha dia {c.closingDay} • Vence dia {c.dueDay})
              </option>
            ))}
          </Select>

          <Input
            label="Descrição da compra"
            placeholder="Ex: Geladeira, Passagem aérea, Supermercado"
            value={purchaseDesc}
            onChange={(e) => setPurchaseDesc(e.target.value)}
            required
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Valor total (R$)"
              placeholder="1.200,00"
              value={purchaseTotal}
              onChange={(e) => setPurchaseTotal(e.target.value)}
              required
            />
            <Input
              label="Parcelas (1 a 48)"
              type="number"
              min={1}
              max={48}
              value={purchaseInstallments}
              onChange={(e) => setPurchaseInstallments(e.target.value)}
              required
            />
            <Input
              label="Data da compra"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              required
            />
          </div>

          <Select
            label="Categoria"
            value={purchaseCategory}
            onChange={(e) => setPurchaseCategory(e.target.value)}
          >
            {expenseCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>

          {purchasePreview && (
            <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              <p>
                {purchasePreview.inst === 1 ? (
                  <>
                    Lançamento à vista de <strong>{formatBRL(purchasePreview.firstPartCents)}</strong>
                  </>
                ) : purchasePreview.hasRemainderOnLast ? (
                  <>
                    Serão lançadas <strong>{purchasePreview.inst - 1}x</strong> de{' '}
                    <strong>{formatBRL(purchasePreview.firstPartCents)}</strong> + última parcela de{' '}
                    <strong>{formatBRL(purchasePreview.lastPartCents)}</strong>
                  </>
                ) : (
                  <>
                    Serão lançadas <strong>{purchasePreview.inst}x</strong> de{' '}
                    <strong>{formatBRL(purchasePreview.firstPartCents)}</strong>
                  </>
                )}
                .
              </p>
              <p>
                1ª fatura de referência:{' '}
                <strong>{formatMonthLabel(purchasePreview.firstMonth)}</strong> (fecha em{' '}
                <strong>{formatDateBR(purchasePreview.closingDate)}</strong> • vence em{' '}
                <strong>{formatDateBR(purchasePreview.dueDate)}</strong>).
              </p>
            </div>
          )}

          <Input
            label="Observações (opcional)"
            value={purchaseNotes}
            onChange={(e) => setPurchaseNotes(e.target.value)}
          />

          {purchaseError && <p className="text-xs font-medium text-red-600">{purchaseError}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setPurchaseModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">Lançar compra</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Registrar Pagamento (Integral ou Parcial) */}
      <Modal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        title={
          activeCard && activeInvoice
            ? `Pagar Fatura de ${formatMonthLabel(activeInvoice.month)} — ${activeCard.name}`
            : 'Registrar Pagamento de Fatura'
        }
        subtitle="Você pode pagar o saldo integral ou registrar um pagamento parcial. Pagamentos não duplicam despesas de consumo."
      >
        {activeCard && activeInvoice && (
          <form onSubmit={handleConfirmPayment} className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50 sm:grid-cols-4">
              <div>
                <p className="text-slate-400">Vencimento</p>
                <p className="font-bold text-slate-900 dark:text-white">
                  {formatDateBR(activeInvoice.dueDate)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Total</p>
                <p className="tabular-nums font-bold">{formatBRL(activeInvoice.totalCents)}</p>
              </div>
              <div>
                <p className="text-slate-400">Já pago</p>
                <p className="tabular-nums font-bold text-emerald-600">
                  {formatBRL(activeInvoice.paidCents)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Em aberto</p>
                <p className="tabular-nums font-extrabold text-blue-600 dark:text-blue-400">
                  {formatBRL(activeInvoice.remainingCents)}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Input
                  label="Valor do pagamento (R$)"
                  placeholder={formatCentsForInput(activeInvoice.remainingCents)}
                  value={payAmountInput}
                  onChange={(e) => setPayAmountInput(e.target.value)}
                  required
                />
                <div className="mt-1.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPayAmountInput(formatCentsForInput(activeInvoice.remainingCents))}
                    className="cursor-pointer text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Preencher saldo integral ({formatBRL(activeInvoice.remainingCents)})
                  </button>
                </div>
              </div>
              <Input
                label="Data efetiva do pagamento"
                type="date"
                value={payDateInput}
                onChange={(e) => setPayDateInput(e.target.value)}
                required
              />
            </div>

            <Input
              label="Conta de origem"
              placeholder="Ex: Conta corrente / Carteira"
              value={paySourceAccount}
              onChange={(e) => setPaySourceAccount(e.target.value)}
              maxLength={60}
            />

            <Input
              label="Observação (opcional)"
              placeholder="Ex: Pagamento parcial via PIX"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              maxLength={300}
            />

            {payError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {payError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPaymentModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="success">
                <CheckCircle2 className="h-4 w-4" />
                Confirmar pagamento
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
