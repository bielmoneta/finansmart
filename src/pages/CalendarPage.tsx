import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  AlertTriangle,
  ArrowUpCircle,
  ArrowDownCircle,
  CreditCard,
  Target,
  CheckCircle2,
  CalendarClock,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { getCardInvoiceSummary, getNormalizedInvoicePayments } from '@/lib/analytics';
import {
  clampDayInMonth,
  currentMonthKey,
  daysInMonth,
  firstDayOfWeekInMonth,
  formatDateBR,
  formatMonthLabel,
  shiftMonthKey,
  todayISO,
} from '@/lib/date';
import { formatBRL } from '@/lib/money';
import { Badge, Button, Card } from '@/components/ui/Primitives';

interface CalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  amountCents: number;
  kind: 'income' | 'expense' | 'card_close' | 'card_due' | 'card_payment' | 'goal_deadline';
  status?: string;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const CalendarPage: React.FC = () => {
  const { data, activeMonth, setActiveMonth, setQuickTransactionOpen } = useFinance();
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());

  const events = useMemo<CalendarEvent[]>(() => {
    if (!data) return [];
    const list: CalendarEvent[] = [];

    // 1. Transações do mês selecionado
    for (const tx of data.transactions) {
      if (tx.date.slice(0, 7) === activeMonth && !tx.isInvoicePayment) {
        list.push({
          id: `tx-${tx.id}`,
          date: tx.date,
          title: tx.description,
          amountCents: tx.amountCents,
          kind: tx.type === 'income' ? 'income' : 'expense',
          status: tx.recurrence !== 'unica' ? `Recorrente (${tx.recurrence})` : undefined,
        });
      }
    }

    // 2. Projetar receitas/despesas mensais recorrentes de meses anteriores que ainda não foram lançadas no mês ativo
    const existingDescSet = new Set(list.map((e) => e.title.toLowerCase()));
    const recurringTemplates = data.transactions.filter(
      (t) => t.recurrence === 'mensal' && t.date.slice(0, 7) < activeMonth && !t.isInvoicePayment
    );
    const seenRecurring = new Set<string>();
    for (const tpl of recurringTemplates) {
      const key = `${tpl.type}:${tpl.description.toLowerCase()}`;
      if (seenRecurring.has(key) || existingDescSet.has(tpl.description.toLowerCase())) continue;
      seenRecurring.add(key);
      const day = Number(tpl.date.slice(8, 10)) || 1;
      list.push({
        id: `proj-${tpl.id}`,
        date: clampDayInMonth(activeMonth, day),
        title: `${tpl.description} (Previsto)`,
        amountCents: tpl.amountCents,
        kind: tpl.type === 'income' ? 'income' : 'expense',
        status: 'Previsão recorrente',
      });
    }

    // 3. Fechamentos e vencimentos de faturas de cartão que caem no mês ativo
    // (ex.: Fatura de Dezembro/2026 fecha em 25/12/2026 e vence em 10/01/2027)
    const candidateRefMonths = [
      shiftMonthKey(activeMonth, -1),
      activeMonth,
      shiftMonthKey(activeMonth, 1),
    ];
    const seenCardEvents = new Set<string>();

    for (const card of data.creditCards) {
      for (const refMonth of candidateRefMonths) {
        const invoice = getCardInvoiceSummary(data, card, refMonth);
        const refLabel = formatMonthLabel(refMonth, true);

        if (invoice.closingDate.slice(0, 7) === activeMonth && (invoice.totalCents > 0 || (card.status || 'ativo') === 'ativo')) {
          const closeId = `close-${invoice.key}`;
          if (!seenCardEvents.has(closeId)) {
            seenCardEvents.add(closeId);
            list.push({
              id: closeId,
              date: invoice.closingDate,
              title: `Fechamento ${card.name} (${refLabel})`,
              amountCents: invoice.totalCents,
              kind: 'card_close',
              status: `Fatura ref. ${formatMonthLabel(refMonth)} • vence ${formatDateBR(invoice.dueDate)}`,
            });
          }
        }

        if (invoice.dueDate.slice(0, 7) === activeMonth && invoice.totalCents > 0) {
          const dueId = `due-${invoice.key}`;
          if (!seenCardEvents.has(dueId)) {
            seenCardEvents.add(dueId);
            const statusText =
              invoice.status === 'paga'
                ? 'Paga'
                : invoice.status === 'atrasada'
                ? `Atrasada • em aberto ${formatBRL(invoice.remainingCents)}`
                : invoice.status === 'parcialmente_paga'
                ? `Parcialmente paga • resta ${formatBRL(invoice.remainingCents)}`
                : `Pendente (Ref. ${refLabel})`;
            list.push({
              id: dueId,
              date: invoice.dueDate,
              title: `Vencimento ${card.name} (${refLabel})`,
              amountCents: invoice.remainingCents > 0 ? invoice.remainingCents : invoice.totalCents,
              kind: 'card_due',
              status: statusText,
            });
          }
        }
      }
    }

    // 4. Pagamentos de faturas registrados com data efetiva neste mês
    const cardNameMap = new Map(data.creditCards.map((c) => [c.id, c.name]));
    for (const pay of getNormalizedInvoicePayments(data)) {
      if (pay.reversedAt) continue;
      if (pay.paidDate.slice(0, 7) !== activeMonth) continue;
      const cardName = cardNameMap.get(pay.cardId) || 'Cartão';
      list.push({
        id: `invpay-${pay.id}`,
        date: pay.paidDate,
        title: `Pagamento Fatura ${cardName} (${formatMonthLabel(pay.referenceMonth, true)})`,
        amountCents: pay.amountCents,
        kind: 'card_payment',
        status: pay.sourceAccount ? `Quitado via ${pay.sourceAccount}` : 'Pagamento registrado',
      });
    }

    // 5. Metas com prazo neste mês
    for (const g of data.goals) {
      if (g.deadlineDate.slice(0, 7) === activeMonth) {
        list.push({
          id: `goal-${g.id}`,
          date: g.deadlineDate,
          title: `Prazo da Meta: ${g.name}`,
          amountCents: Math.max(0, g.targetCents - g.currentCents),
          kind: 'goal_deadline',
          status: g.currentCents >= g.targetCents ? 'Concluída' : 'Em andamento',
        });
      }
    }

    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [data, activeMonth]);

  if (!data) return null;

  const totalDays = daysInMonth(activeMonth);
  const startOffset = firstDayOfWeekInMonth(activeMonth);
  const today = todayISO();

  const eventsByDate = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const arr = eventsByDate.get(ev.date) || [];
    arr.push(ev);
    eventsByDate.set(ev.date, arr);
  }

  const invoiceDueAlertsEnabled = data.profile.notifications.invoiceDueAlerts;

  // Alertas de vencimentos pendentes próximos ou atrasados (respeita preferência do usuário para faturas)
  const upcomingAlerts = events.filter((ev) => {
    if (ev.status === 'Paga') return false;
    if (ev.kind === 'card_due') {
      if (!invoiceDueAlertsEnabled) return false;
      return true;
    }
    if (ev.kind === 'expense') {
      return ev.date >= today;
    }
    return false;
  });

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];

  const kindColor = (k: CalendarEvent['kind']) => {
    switch (k) {
      case 'income':
        return 'bg-emerald-500 text-white';
      case 'expense':
        return 'bg-red-500 text-white';
      case 'card_close':
        return 'bg-violet-600 text-white';
      case 'card_due':
        return 'bg-amber-500 text-white';
      case 'card_payment':
        return 'bg-teal-600 text-white';
      case 'goal_deadline':
        return 'bg-blue-600 text-white';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Calendário Financeiro — {formatMonthLabel(activeMonth)}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Visualize recebimentos, contas, vencimentos de cartão e prazos de metas em um só lugar.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setActiveMonth(currentMonthKey());
            setSelectedDate(todayISO());
          }}
        >
          <CalendarDays className="h-4 w-4" />
          Ir para Hoje
        </Button>
      </div>

      {/* Legenda + Alertas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Receitas
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Contas / Despesas
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-violet-600" /> Fechamento de Fatura
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Vencimento de Cartão
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-600" /> Pagamento de Fatura
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Prazos de Metas
          </span>
        </div>

        {upcomingAlerts.length > 0 && (
          <Badge tone="warning">
            <AlertTriangle className="h-3.5 w-3.5" />
            {upcomingAlerts.length} compromisso(s) a vencer no mês
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Grade do Calendário */}
        <Card className="xl:col-span-2" padding="sm">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-2">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: startOffset }).map((_, idx) => (
              <div key={`empty-${idx}`} className="min-h-20 rounded-xl bg-slate-50/40 dark:bg-slate-900/30" />
            ))}

            {Array.from({ length: totalDays }, (_, idx) => {
              const dayNum = idx + 1;
              const iso = `${activeMonth}-${String(dayNum).padStart(2, '0')}`;
              const dayEvents = eventsByDate.get(iso) || [];
              const isToday = iso === today;
              const isSelected = iso === selectedDate;

              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  className={`flex min-h-20 cursor-pointer flex-col items-start rounded-xl border p-1.5 text-left transition-all ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/60 ring-2 ring-blue-500/20 dark:bg-blue-950/30'
                      : isToday
                      ? 'border-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200/70 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      isToday
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {dayNum}
                  </span>

                  <div className="mt-1 flex w-full flex-col gap-1">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <div
                        key={ev.id}
                        className={`truncate rounded px-1 py-0.5 text-[10px] font-semibold ${kindColor(
                          ev.kind
                        )}`}
                        title={`${ev.title} — ${formatBRL(ev.amountCents)}`}
                      >
                        {ev.title}
                      </div>
                    ))}
                    {dayEvents.length > 2 && (
                      <span className="text-[10px] font-semibold text-slate-400">
                        +{dayEvents.length - 2} mais
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Painel Lateral: Detalhes do Dia + Próximos Vencimentos */}
        <div className="space-y-4">
          <Card>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Eventos em {formatDateBR(selectedDate)}
            </h3>
            {selectedDayEvents.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Nenhum recebimento ou vencimento programado para esta data.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {selectedDayEvents.map((ev) => {
                  const Icon =
                    ev.kind === 'income'
                      ? ArrowUpCircle
                      : ev.kind === 'expense'
                      ? ArrowDownCircle
                      : ev.kind === 'card_close'
                      ? CalendarClock
                      : ev.kind === 'card_due'
                      ? CreditCard
                      : ev.kind === 'card_payment'
                      ? CheckCircle2
                      : Target;
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            ev.kind === 'income'
                              ? 'text-emerald-500'
                              : ev.kind === 'expense'
                              ? 'text-red-500'
                              : ev.kind === 'card_close'
                              ? 'text-violet-500'
                              : ev.kind === 'card_due'
                              ? 'text-amber-500'
                              : ev.kind === 'card_payment'
                              ? 'text-teal-500'
                              : 'text-blue-500'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                            {ev.title}
                          </p>
                          {ev.status && <p className="text-[11px] text-slate-400">{ev.status}</p>}
                        </div>
                      </div>
                      <span className="shrink-0 tabular-nums text-xs font-bold text-slate-900 dark:text-white">
                        {formatBRL(ev.amountCents)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              Próximos Vencimentos e Contas do Mês
            </h3>
            {upcomingAlerts.length === 0 ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  {events.length === 0
                    ? `Nenhum compromisso, recebimento ou despesa cadastrado em ${formatMonthLabel(activeMonth)}.`
                    : 'Nenhum vencimento pendente restante neste mês.'}
                </p>
                {events.length === 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setQuickTransactionOpen(true)}
                  >
                    Adicionar movimentação
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingAlerts.slice(0, 8).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2 text-xs dark:border-amber-900/40 dark:bg-amber-950/20"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                        {ev.title}
                      </p>
                      <p className="text-[11px] text-slate-500">Vence em {formatDateBR(ev.date)}</p>
                    </div>
                    <span className="shrink-0 tabular-nums font-bold text-amber-800 dark:text-amber-300">
                      {formatBRL(ev.amountCents)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
