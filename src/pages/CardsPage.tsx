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
} from 'lucide-react';
import { CreditCard } from '@/types/finance';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import { getCardInvoiceSummary, getCardUsedLimitCents } from '@/lib/analytics';
import {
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
    deleteCardPurchase,
    payCardInvoice,
    unpayCardInvoice,
  } = useFinance();

  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);

  // Form Criar / Editar Cartão
  const [cardName, setCardName] = useState('');
  const [cardBrand, setCardBrand] = useState('Mastercard');
  const [cardColor, setCardColor] = useState('#7C3AED');
  const [cardLimit, setCardLimit] = useState('');
  const [closingDay, setClosingDay] = useState('25');
  const [dueDay, setDueDay] = useState('5');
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
  const activeCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0] || null,
    [cards, selectedCardId]
  );

  // Próximas 6 faturas (compromissos futuros)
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
      return {
        month: m,
        label: formatMonthLabel(m, true),
        total: fromCents(totalCents),
        totalCents,
      };
    });
  }, [data, upcomingMonths]);

  if (!data) return null;

  const activeInvoice = activeCard ? getCardInvoiceSummary(data, activeCard, activeMonth) : null;

  const openCreateCardModal = () => {
    setEditingCard(null);
    setCardName('');
    setCardBrand('Mastercard');
    setCardColor('#7C3AED');
    setCardLimit('');
    setClosingDay('25');
    setDueDay('5');
    setCardError('');
    setCardModalOpen(true);
  };

  const openEditCardModal = (card: CreditCard) => {
    setEditingCard(card);
    setCardName(card.name);
    setCardBrand(card.brand);
    setCardColor(card.color);
    setCardLimit(formatCentsForInput(card.limitCents));
    setClosingDay(String(card.closingDay));
    setDueDay(String(card.dueDay));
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
    if (containsSensitiveCardNumber(cardName)) {
      setCardError(
        'Por segurança, não informe o número completo do cartão. Use apenas um apelido (ex: Nubank, Inter).'
      );
      return;
    }
    if (limitCents <= 0) {
      setCardError('Informe um limite total válido.');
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

    const payload = {
      name: cardName.trim(),
      brand: cardBrand,
      color: cardColor,
      limitCents,
      closingDay: closeNum,
      dueDay: dueNum,
    };

    if (editingCard) {
      updateCreditCard(editingCard.id, payload);
    } else {
      addCreditCard(payload);
    }

    closeCardModal();
    setCardName('');
    setCardLimit('');
  };

  const handleOpenPurchaseModal = () => {
    setPurchaseCardId(activeCard?.id || cards[0]?.id || '');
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
    const card = cards.find((c) => c.id === purchaseCardId);
    if (!card) {
      setPurchaseError('Selecione um cartão.');
      return;
    }
    const totalCents = parseBRLToCents(purchaseTotal);
    const inst = Math.max(1, Math.min(36, Math.floor(Number(purchaseInstallments) || 1)));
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
    });
    setPurchaseModalOpen(false);
  };

  const paidHistory = Object.values(data.paidInvoices).sort((a, b) =>
    b.paidDate.localeCompare(a.paidDate)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Cartões de Crédito e Parcelas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Controle limites, parcelas alocadas mês a mês e faturas futuras sem duplicidade.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={openCreateCardModal}>
            <Plus className="h-4 w-4" />
            Novo Cartão
          </Button>
          {cards.length > 0 && (
            <Button size="sm" onClick={handleOpenPurchaseModal}>
              <ShoppingBag className="h-4 w-4" />
              Lançar Compra no Cartão
            </Button>
          )}
        </div>
      </div>

      {/* Explicação anti-duplicidade */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <p>
          <strong>Sem duplicidade e registro manual seguro:</strong> os cartões cadastrados aqui são
          registros manuais para organização financeira (sem integração bancária automática) — nunca
          informe número completo, CVV ou senha. Cada parcela aparece na fatura do mês
          correspondente sem somar a despesa duas vezes ao pagar a fatura.
        </p>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          icon={<CreditCardIcon className="h-6 w-6" />}
          title="Nenhum cartão cadastrado"
          description="Cadastre seus cartões de crédito com limite, fechamento e vencimento para acompanhar parcelas e faturas futuras."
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
              const used = getCardUsedLimitCents(data, card.id);
              const available = Math.max(0, card.limitCents - used);
              const usedPct = percentage(used, card.limitCents);
              const invoiceThisMonth = getCardInvoiceSummary(data, card, activeMonth);
              const isSelected = activeCard?.id === card.id;

              return (
                <div
                  key={card.id}
                  onClick={() => setSelectedCardId(card.id)}
                  className={`cursor-pointer rounded-2xl border p-5 transition-all ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-slate-900'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div
                    className="mb-4 flex items-start justify-between rounded-xl p-4 text-white shadow-sm"
                    style={{
                      background: `linear-gradient(135deg, ${card.color}, #0f172a)`,
                    }}
                  >
                    <div>
                      <p className="text-[11px] font-medium tracking-wider uppercase opacity-80">
                        {card.brand}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold">{card.name}</h3>
                      <p className="mt-2 text-xs opacity-85">
                        Fecha dia {card.closingDay} • Vence dia {card.dueDay}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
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
                          deleteCreditCard(card.id);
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
                      <span className="text-slate-500">Limite utilizado ({formatPercent(usedPct, 0)})</span>
                      <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatBRL(used)} / {formatBRL(card.limitCents)}
                      </span>
                    </div>
                    <ProgressBar percent={usedPct} tone="auto" height="sm" />
                    <div className="flex items-center justify-between pt-2 text-xs">
                      <div>
                        <p className="text-slate-400">Disponível</p>
                        <p className="tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                          {formatBRL(available)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-slate-400">Fatura {formatMonthLabel(activeMonth, true)}</p>
                        <p className="tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatBRL(invoiceThisMonth.totalCents)}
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
            {activeCard && activeInvoice && (
              <Card className="lg:col-span-2">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Fatura {activeCard.name} — {formatMonthLabel(activeMonth)}
                      </h3>
                      <Badge
                        tone={
                          activeInvoice.status === 'paga'
                            ? 'success'
                            : activeInvoice.status === 'fechada'
                            ? 'danger'
                            : activeInvoice.status === 'futura'
                            ? 'info'
                            : 'warning'
                        }
                      >
                        {activeInvoice.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <Calendar className="h-3.5 w-3.5" />
                      Fechamento: {formatDateBR(activeInvoice.closingDate)} • Vencimento:{' '}
                      {formatDateBR(activeInvoice.dueDate)}
                    </p>
                    <div className="mt-2.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditCardModal(activeCard)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar cartão
                      </Button>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-slate-400">Total da fatura</p>
                    <p className="tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
                      {formatBRL(activeInvoice.totalCents)}
                    </p>
                    <div className="mt-2">
                      {activeInvoice.status === 'paga' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => unpayCardInvoice(activeCard.id, activeMonth)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Estornar pagamento
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="success"
                          disabled={activeInvoice.totalCents <= 0}
                          onClick={() =>
                            payCardInvoice(activeCard.id, activeMonth, activeInvoice.totalCents)
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Pagar fatura
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {activeInvoice.items.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">
                    Nenhuma parcela lançada nesta fatura de {formatMonthLabel(activeMonth)}.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeInvoice.items.map((item) => (
                      <div
                        key={`${item.purchaseId}-${item.installmentNumber}`}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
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
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatBRL(item.amountCents)}
                          </span>
                          <button
                            type="button"
                            onClick={() => deleteCardPurchase(item.purchaseId)}
                            title="Excluir compra (todas as parcelas)"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {/* Compromissos Futuros (Próximas 6 Faturas) */}
            <Card>
              <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
                Próximas Faturas (Todos os Cartões)
              </h3>
              <p className="mb-4 text-xs text-slate-500">
                Compromissos já parcelados nos próximos 6 meses
              </p>

              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={upcomingTotalChart}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v) => `R$${v}`}
                    />
                    <Tooltip
                      formatter={(value: number) => formatBRL(Math.round(value * 100))}
                      contentStyle={{
                        backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="total" name="Faturas previstas" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {upcomingTotalChart.map((row) => (
                  <div key={row.month} className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {formatMonthLabel(row.month)}
                    </span>
                    <span className="tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatBRL(row.totalCents)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Histórico de Faturas Pagas */}
          {paidHistory.length > 0 && (
            <Card>
              <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
                Histórico de Faturas Pagas
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {paidHistory.map((p) => {
                  const card = cards.find((c) => c.id === p.cardId);
                  return (
                    <div key={p.key} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-100">
                          {card?.name || 'Cartão'} — Fatura {formatMonthLabel(p.month)}
                        </p>
                        <p className="text-xs text-slate-500">
                          Paga em {formatDateBR(p.paidDate)}
                        </p>
                      </div>
                      <Badge tone="success">{formatBRL(p.amountCents)}</Badge>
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
            ? 'Altere apelido, bandeira, limite total, cor ou dias de fechamento e vencimento.'
            : undefined
        }
      >
        <form onSubmit={handleSaveCard} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nome do cartão"
              placeholder="Ex: Nubank, Inter, Itaú"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              maxLength={60}
              required
            />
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
          </div>

          <Input
            label="Limite total (R$)"
            placeholder="5.000,00"
            value={cardLimit}
            onChange={(e) => setCardLimit(e.target.value)}
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Dia de fechamento"
              type="number"
              min={1}
              max={31}
              step={1}
              value={closingDay}
              onChange={(e) => setClosingDay(e.target.value)}
              required
            />
            <Input
              label="Dia de vencimento / pagamento"
              type="number"
              min={1}
              max={31}
              step={1}
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              required
            />
          </div>

          {editingCard && (
            <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              <p>
                As novas datas de fechamento e vencimento atualizam imediatamente o resumo das
                faturas e passam a valer para novas compras. Compras já parceladas mantêm a fatura
                inicial em que foram lançadas.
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
                    cardColor === c.hex ? 'scale-110 border-slate-900 dark:border-white' : 'border-transparent'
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
        subtitle="Parcelas são divididas em centavos exatos nas faturas futuras correspondentes."
      >
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <Select
            label="Cartão"
            value={purchaseCardId}
            onChange={(e) => setPurchaseCardId(e.target.value)}
          >
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (Fecha dia {c.closingDay})
              </option>
            ))}
          </Select>

          <Input
            label="Descrição da compra"
            placeholder="Ex: Geladeira, Passagem aérea, Farmácia"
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
              label="Parcelas (1 a 36)"
              type="number"
              min={1}
              max={36}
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

          {parseBRLToCents(purchaseTotal) > 0 && Number(purchaseInstallments) > 0 && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-300">
              Serão lançadas <strong>{Math.max(1, Number(purchaseInstallments))}x</strong> de aprox.{' '}
              <strong>
                {formatBRL(
                  Math.round(parseBRLToCents(purchaseTotal) / Math.max(1, Number(purchaseInstallments)))
                )}
              </strong>
              , iniciando na fatura de{' '}
              <strong>
                {formatMonthLabel(
                  resolveFirstInvoiceMonth(
                    purchaseDate,
                    cards.find((c) => c.id === purchaseCardId)?.closingDay || 25
                  )
                )}
              </strong>
              .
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
    </div>
  );
};
