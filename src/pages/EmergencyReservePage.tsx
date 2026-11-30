import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  AlertCircle,
  Plus,
  Minus,
  Sparkles,
  CheckCircle2,
  Calendar,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { estimateEssentialExpensesCents } from '@/lib/analytics';
import {
  formatBRL,
  formatCentsForInput,
  formatPercent,
  parseBRLToCents,
  percentage,
  sumCents,
} from '@/lib/money';
import { addMonthsToISO, formatDateBR, todayISO } from '@/lib/date';
import { RISKY_ASSET_CLASSES } from '@/types/finance';
import { Badge, Button, Card, Input, Modal, ProgressBar, StatCard } from '@/components/ui/Primitives';

const COVERAGE_OPTIONS: (3 | 6 | 9 | 12)[] = [3, 6, 9, 12];

export const EmergencyReservePage: React.FC = () => {
  const {
    data,
    activeMonth,
    updateEmergencyReserve,
    addEmergencyMovement,
    showToast,
  } = useFinance();

  const er = data?.emergencyReserve;

  const [essentialInput, setEssentialInput] = useState('');
  const [plannedInput, setPlannedInput] = useState('');
  const [currentInput, setCurrentInput] = useState('');

  // Modal Aporte / Resgate
  const [movModal, setMovModal] = useState<'aporte' | 'resgate' | null>(null);
  const [movAmount, setMovAmount] = useState('');
  const [movDate, setMovDate] = useState(todayISO());
  const [movNote, setMovNote] = useState('');

  useEffect(() => {
    if (!er) return;
    setEssentialInput(
      er.monthlyEssentialExpensesCents > 0
        ? formatCentsForInput(er.monthlyEssentialExpensesCents)
        : ''
    );
    setPlannedInput(
      er.plannedMonthlyContributionCents > 0
        ? formatCentsForInput(er.plannedMonthlyContributionCents)
        : ''
    );
    setCurrentInput(
      er.currentReserveCents > 0 ? formatCentsForInput(er.currentReserveCents) : '0,00'
    );
  }, [er]);

  const detectedEssential = useMemo(
    () => (data ? estimateEssentialExpensesCents(data, activeMonth) : 0),
    [data, activeMonth]
  );

  if (!data || !er) return null;

  const recommendedCents = er.monthlyEssentialExpensesCents * er.coverageMonths;
  const missingCents = Math.max(0, recommendedCents - er.currentReserveCents);
  const pct = percentage(er.currentReserveCents, recommendedCents);

  // Aporte mensal sugerido (se o usuário não definiu, sugere completar em 12 meses ou 20% da renda)
  const suggestedMonthlyCents =
    er.plannedMonthlyContributionCents > 0
      ? er.plannedMonthlyContributionCents
      : missingCents > 0
      ? Math.ceil(missingCents / 12)
      : 0;

  const monthsToComplete =
    missingCents === 0
      ? 0
      : suggestedMonthlyCents > 0
      ? Math.ceil(missingCents / suggestedMonthlyCents)
      : null;

  const forecastDate =
    monthsToComplete !== null ? addMonthsToISO(todayISO(), monthsToComplete) : null;

  // Calcula separadamente ativos de risco na carteira para evidenciar que NÃO entram na reserva
  const riskyInvestmentsCents = sumCents(
    data.investments
      .filter((inv) => RISKY_ASSET_CLASSES.includes(inv.assetClass))
      .map((inv) => inv.currentValueCents)
  );

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const ess = parseBRLToCents(essentialInput);
    const plan = parseBRLToCents(plannedInput);
    const cur = parseBRLToCents(currentInput);
    updateEmergencyReserve({
      monthlyEssentialExpensesCents: Math.max(0, ess),
      plannedMonthlyContributionCents: Math.max(0, plan),
      currentReserveCents: Math.max(0, cur),
    });
    showToast({ type: 'success', title: 'Planejamento da reserva atualizado!' });
  };

  const handleConfirmMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!movModal) return;
    const cents = parseBRLToCents(movAmount);
    if (cents <= 0) return;
    addEmergencyMovement(movModal, cents, movDate, movNote.trim());
    setMovModal(null);
    setMovAmount('');
    setMovNote('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Reserva de Emergência
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Seu colchão de segurança financeira em liquidez imediata — protegido contra imprevistos.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setMovModal('resgate')}>
            <Minus className="h-4 w-4 text-red-500" />
            Resgate
          </Button>
          <Button variant="success" size="sm" onClick={() => setMovModal('aporte')}>
            <Plus className="h-4 w-4" />
            Adicionar à reserva
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={`Reserva Recomendada (${er.coverageMonths} meses)`}
          value={formatBRL(recommendedCents)}
          subtitle={
            recommendedCents > 0
              ? `${formatBRL(er.monthlyEssentialExpensesCents)} × ${er.coverageMonths} meses`
              : 'Informe suas despesas essenciais abaixo'
          }
          icon={<ShieldCheck className="h-5 w-5" />}
          tone={recommendedCents > 0 ? 'info' : 'default'}
        />
        <StatCard
          title="Valor Acumulado"
          value={formatBRL(er.currentReserveCents)}
          subtitle={recommendedCents > 0 ? `${formatPercent(pct)} concluído` : 'Sem meta calculada ainda'}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone={er.currentReserveCents > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title="Quanto Falta"
          value={formatBRL(missingCents)}
          subtitle={
            recommendedCents === 0
              ? 'Defina suas despesas essenciais'
              : missingCents === 0
              ? 'Reserva completa!'
              : 'Para atingir 100% da meta'
          }
          icon={<TrendingUp className="h-5 w-5" />}
          tone={recommendedCents === 0 ? 'default' : missingCents === 0 ? 'positive' : 'warning'}
        />
        <StatCard
          title="Previsão de Conclusão"
          value={
            recommendedCents === 0
              ? '—'
              : missingCents === 0
              ? 'Concluída'
              : forecastDate
              ? formatDateBR(forecastDate)
              : 'Defina aporte'
          }
          subtitle={
            recommendedCents === 0
              ? 'Preencha despesas essenciais e aporte'
              : missingCents === 0
              ? 'Parabéns pela proteção!'
              : monthsToComplete
              ? `~${monthsToComplete} meses guardando ${formatBRL(suggestedMonthlyCents)}/mês`
              : 'Informe seu aporte mensal sugerido'
          }
          icon={<Calendar className="h-5 w-5" />}
          tone="default"
        />
      </div>

      {/* Progresso Visual */}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Progresso da Proteção Financeira
            </h3>
            <p className="text-xs text-slate-500">
              {er.monthlyEssentialExpensesCents > 0 ? (
                <>
                  Cobertura atual equivalente a{' '}
                  <strong>
                    {(er.currentReserveCents / er.monthlyEssentialExpensesCents)
                      .toFixed(1)
                      .replace('.', ',')}{' '}
                    meses
                  </strong>{' '}
                  de despesas essenciais.
                </>
              ) : (
                'Informe suas despesas essenciais mensais abaixo para calcular sua cobertura ideal.'
              )}
            </p>
          </div>
          <Badge
            tone={
              recommendedCents === 0
                ? 'neutral'
                : pct >= 100
                ? 'success'
                : pct >= 50
                ? 'info'
                : 'warning'
            }
          >
            {recommendedCents > 0 ? `${formatPercent(pct)} da meta` : 'Aguardando configuração'}
          </Badge>
        </div>
        <ProgressBar percent={recommendedCents > 0 ? pct : 0} tone={pct >= 100 ? 'success' : 'primary'} />
      </Card>

      {/* Configuração + Regra de Exclusão de Ativos de Risco */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
            Parâmetros do Planejamento
          </h3>
          <form onSubmit={handleSaveConfig} className="space-y-5">
            <div>
              <label className="mb-2 block text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
                Quantos meses de cobertura deseja manter?
              </label>
              <div className="grid grid-cols-4 gap-2">
                {COVERAGE_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateEmergencyReserve({ coverageMonths: m })}
                    className={`cursor-pointer rounded-xl border py-3 text-center transition-all ${
                      er.coverageMonths === m
                        ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-lg font-extrabold">{m}</div>
                    <div className="text-[11px] opacity-85">meses</div>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Fórmula: <strong>Reserva recomendada = Despesas essenciais mensais × Meses de cobertura</strong>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Input
                  label="Despesas essenciais mensais (R$)"
                  value={essentialInput}
                  onChange={(e) => setEssentialInput(e.target.value)}
                  placeholder="3.000,00"
                />
                {detectedEssential > 0 && (
                  <button
                    type="button"
                    onClick={() => setEssentialInput(formatCentsForInput(detectedEssential))}
                    className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Sparkles className="h-3 w-3" />
                    Usar estimado dos seus gastos ({formatBRL(detectedEssential)})
                  </button>
                )}
              </div>

              <Input
                label="Valor atual da reserva (R$)"
                value={currentInput}
                onChange={(e) => setCurrentInput(e.target.value)}
                placeholder="0,00"
              />

              <Input
                label="Aporte mensal planejado (R$)"
                value={plannedInput}
                onChange={(e) => setPlannedInput(e.target.value)}
                placeholder="500,00"
                hint="Usado para estimar a data de conclusão"
              />
            </div>

            <div className="flex justify-end">
              <Button type="submit">Salvar planejamento da reserva</Button>
            </div>
          </form>
        </Card>

        {/* Aviso de Risco e Liquidez */}
        <Card className="flex flex-col justify-between gap-4 border-amber-200/80 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-bold">Regra de Liquidez e Segurança</h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              O FinanSmart <strong>não considera investimentos de risco</strong> (Ações, FIIs, ETFs
              e Criptomoedas) como saldo disponível da reserva de emergência, pois sofrem oscilações
              de mercado justamente quando você pode precisar sacar com urgência.
            </p>
            <div className="rounded-xl border border-amber-200 bg-white/80 p-3 text-xs dark:border-amber-900/40 dark:bg-slate-900/70">
              <p className="text-slate-500">Ativos de risco na sua carteira (excluídos da reserva):</p>
              <p className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-white">
                {formatBRL(riskyInvestmentsCents)}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Opções tradicionalmente utilizadas para reserva priorizam liquidez diária (D+0/D+1) e
            baixíssima volatilidade.
          </p>
        </Card>
      </div>

      {/* Histórico de Movimentações da Reserva */}
      <Card>
        <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
          Histórico de Aportes e Resgates da Reserva
        </h3>
        {er.history.length === 0 ? (
          <p className="text-xs text-slate-500">
            Nenhum movimento registrado ainda. Clique em "Adicionar à reserva" para registrar seu
            primeiro depósito.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {er.history.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {h.type === 'aporte' ? 'Aporte na reserva' : 'Resgate da reserva'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDateBR(h.date)} {h.note ? `• ${h.note}` : ''}
                  </p>
                </div>
                <span
                  className={`tabular-nums font-bold ${
                    h.type === 'aporte'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {h.type === 'aporte' ? '+' : '-'}
                  {formatBRL(h.amountCents)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Modal Aporte / Resgate */}
      <Modal
        open={Boolean(movModal)}
        onClose={() => setMovModal(null)}
        title={movModal === 'aporte' ? 'Adicionar à Reserva de Emergência' : 'Registrar Resgate da Reserva'}
      >
        <form onSubmit={handleConfirmMovement} className="space-y-4">
          <Input
            label="Valor (R$)"
            placeholder="500,00"
            value={movAmount}
            onChange={(e) => setMovAmount(e.target.value)}
            required
          />
          <Input
            label="Data"
            type="date"
            value={movDate}
            onChange={(e) => setMovDate(e.target.value)}
            required
          />
          <Input
            label="Observação"
            placeholder="Ex: Aporte Tesouro Selic, CDB liquidez diária..."
            value={movNote}
            onChange={(e) => setMovNote(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMovModal(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant={movModal === 'aporte' ? 'success' : 'danger'}>
              Confirmar
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
