import React, { useMemo, useState } from 'react';
import {
  PiggyBank,
  TrendingUp,
  ShoppingCart,
  Info,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  BarChart,
  Bar,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import { getMonthMetrics } from '@/lib/analytics';
import {
  CapitalizationFrequency,
  calculateCompoundInterest,
  formatBRL,
  formatPercent,
  fromCents,
  parseBRLToCents,
  percentage,
} from '@/lib/money';
import { Badge, Card, Input, Select } from '@/components/ui/Primitives';

export const SimulatorsPage: React.FC = () => {
  const { data, activeMonth } = useFinance();
  const [tab, setTab] = useState<'savings' | 'compound' | 'purchase'>('savings');

  // 1. Simulação de economia
  const [monthlySaveInput, setMonthlySaveInput] = useState('400,00');
  const [saveRefRate, setSaveRefRate] = useState('8');

  // 2. Juros compostos
  const [initialCap, setInitialCap] = useState('2.000,00');
  const [monthlyContrib, setMonthlyContrib] = useState('500,00');
  const [rateValue, setRateValue] = useState('10');
  const [ratePeriod, setRatePeriod] = useState<'anual' | 'mensal'>('anual');
  const [durationVal, setDurationVal] = useState('10');
  const [durationUnit, setDurationUnit] = useState<'anos' | 'meses'>('anos');
  const [frequency, setFrequency] = useState<CapitalizationFrequency>('mensal');

  // 3. Simulação de compras
  const [itemName, setItemName] = useState('Notebook Novo');
  const [itemPrice, setItemPrice] = useState('4.500,00');
  const [cashDiscountPct, setCashDiscountPct] = useState('10');
  const [installmentsCount, setInstallmentsCount] = useState('12');
  const [installmentMonthlyRate, setInstallmentMonthlyRate] = useState('1.5');
  const [savePerMonthForItem, setSavePerMonthForItem] = useState('600,00');

  const monthMetrics = useMemo(
    () => (data ? getMonthMetrics(data, activeMonth) : null),
    [data, activeMonth]
  );

  // Cálculo Simulação de Economia (6, 12, 24, 36, 60 meses)
  const savingsHorizons = useMemo(() => {
    const mCents = Math.max(0, parseBRLToCents(monthlySaveInput));
    const rateNum = Math.max(0, Number(saveRefRate.replace(',', '.')) || 0);
    return [6, 12, 24, 36, 60].map((months) => {
      const noYield = mCents * months;
      const withYield = calculateCompoundInterest({
        initialCents: 0,
        monthlyContributionCents: mCents,
        annualRatePercent: rateNum,
        months,
        frequency: 'mensal',
      }).finalAmountCents;
      return {
        months,
        label: months < 12 ? `${months} meses` : `${months / 12} ${months === 12 ? 'ano' : 'anos'}`,
        noYieldCents: noYield,
        withYieldCents: withYield,
        noYield: fromCents(noYield),
        withYield: fromCents(withYield),
      };
    });
  }, [monthlySaveInput, saveRefRate]);

  // Cálculo Juros Compostos
  const compoundAnnualRate = useMemo(() => {
    const r = Math.max(0, Number(rateValue.replace(',', '.')) || 0);
    if (ratePeriod === 'anual') return r;
    return (Math.pow(1 + r / 100, 12) - 1) * 100;
  }, [rateValue, ratePeriod]);

  const compoundMonths = useMemo(() => {
    const d = Math.max(1, Math.floor(Number(durationVal) || 1));
    return durationUnit === 'anos' ? d * 12 : d;
  }, [durationVal, durationUnit]);

  const compoundResult = useMemo(
    () =>
      calculateCompoundInterest({
        initialCents: parseBRLToCents(initialCap),
        monthlyContributionCents: parseBRLToCents(monthlyContrib),
        annualRatePercent: compoundAnnualRate,
        months: compoundMonths,
        frequency,
      }),
    [initialCap, monthlyContrib, compoundAnnualRate, compoundMonths, frequency]
  );

  // Comparativo de taxas (conservadora, informada, arrojada)
  const rateComparisons = useMemo(() => {
    const rates = [
      { label: 'Conservadora (6% a.a.)', rate: 6 },
      { label: `Simulada (${compoundAnnualRate.toFixed(1).replace('.', ',')}% a.a.)`, rate: compoundAnnualRate },
      { label: 'Referência 12% a.a.', rate: 12 },
    ];
    return rates.map((item) => ({
      ...item,
      res: calculateCompoundInterest({
        initialCents: parseBRLToCents(initialCap),
        monthlyContributionCents: parseBRLToCents(monthlyContrib),
        annualRatePercent: item.rate,
        months: compoundMonths,
        frequency,
      }),
    }));
  }, [initialCap, monthlyContrib, compoundAnnualRate, compoundMonths, frequency]);

  // Simulação de Compras
  const purchaseAnalysis = useMemo(() => {
    const priceCents = Math.max(0, parseBRLToCents(itemPrice));
    const discPct = Math.max(0, Math.min(80, Number(cashDiscountPct.replace(',', '.')) || 0));
    const n = Math.max(1, Math.min(48, Math.floor(Number(installmentsCount) || 1)));
    const monthlyInterest = Math.max(0, Number(installmentMonthlyRate.replace(',', '.')) || 0) / 100;
    const saveMonthlyCents = Math.max(100, parseBRLToCents(savePerMonthForItem));

    // Opção 1: À vista
    const cashPriceCents = Math.round(priceCents * (1 - discPct / 100));
    const cashDiscountCents = priceCents - cashPriceCents;

    // Opção 2: Parcelado (Tabela Price se houver juros, senão divisão simples)
    let installmentCents = Math.round(priceCents / n);
    let totalInstallmentCents = priceCents;
    if (monthlyInterest > 0) {
      const factor =
        (monthlyInterest * Math.pow(1 + monthlyInterest, n)) /
        (Math.pow(1 + monthlyInterest, n) - 1);
      installmentCents = Math.round(priceCents * factor);
      totalInstallmentCents = installmentCents * n;
    }
    const extraPaidVsCashCents = totalInstallmentCents - cashPriceCents;

    // Opção 3: Guardar antes de comprar (e pagar à vista com desconto!)
    const monthsSaving = cashPriceCents > 0 ? Math.ceil(cashPriceCents / saveMonthlyCents) : 0;
    const savedWithYield = calculateCompoundInterest({
      initialCents: 0,
      monthlyContributionCents: saveMonthlyCents,
      annualRatePercent: 9,
      months: Math.max(1, monthsSaving),
      frequency: 'mensal',
    });
    const yieldBonusCents = monthsSaving > 0 ? savedWithYield.totalInterestCents : 0;
    const netOutOfPocketSaving = Math.max(0, cashPriceCents - yieldBonusCents);

    const userIncome =
      (monthMetrics?.incomeCents || 0) || data?.profile.monthlyIncomeCents || 0;
    const installmentBudgetImpactPct =
      userIncome > 0 ? percentage(installmentCents, userIncome) : 0;

    return {
      priceCents,
      cashPriceCents,
      cashDiscountCents,
      n,
      installmentCents,
      totalInstallmentCents,
      extraPaidVsCashCents,
      monthsSaving,
      yieldBonusCents,
      netOutOfPocketSaving,
      installmentBudgetImpactPct,
      userIncome,
    };
  }, [
    itemPrice,
    cashDiscountPct,
    installmentsCount,
    installmentMonthlyRate,
    savePerMonthForItem,
    monthMetrics,
    data?.profile.monthlyIncomeCents,
  ]);

  if (!data) return null;

  const tooltipStyle = {
    backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: data.profile.theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    fontSize: '12px',
  };

  // Subsample schedule for smooth chart readability
  const chartSchedule = compoundResult.schedule.filter(
    (_, idx, arr) =>
      arr.length <= 36 ||
      idx === 0 ||
      idx === arr.length - 1 ||
      idx % Math.ceil(arr.length / 30) === 0
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Simulador Financeiro
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Simule economias, juros compostos e decisões de compra antes de comprometer seu orçamento.
        </p>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['savings', 'Simulação de Economia', PiggyBank],
            ['compound', 'Juros Compostos', TrendingUp],
            ['purchase', 'Simulação de Compras', ShoppingCart],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              tab === key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* ABA 1: Simulação de Economia */}
      {tab === 'savings' && (
        <div className="space-y-6 animate-fade-in">
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Quanto você pretende economizar por mês? (R$)"
                value={monthlySaveInput}
                onChange={(e) => setMonthlySaveInput(e.target.value)}
                placeholder="400,00"
              />
              <Input
                label="Taxa anual de referência para comparação (% a.a.)"
                value={saveRefRate}
                onChange={(e) => setSaveRefRate(e.target.value)}
                placeholder="8"
                hint="Opcional: compara apenas guardar vs projetar rendimento ilustrativo"
              />
            </div>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {savingsHorizons.map((h) => (
                <div
                  key={h.months}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <Badge tone="info">{h.label}</Badge>
                  <p className="mt-2 text-[11px] text-slate-500">Total guardado (sem juros)</p>
                  <p className="tabular-nums text-lg font-extrabold text-slate-900 dark:text-white">
                    {formatBRL(h.noYieldCents)}
                  </p>
                  <p className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-400">
                    Projeção a {saveRefRate}% a.a.
                  </p>
                  <p className="tabular-nums text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {formatBRL(h.withYieldCents)}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Evolução da Economia (6 a 60 meses)
            </h3>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={savingsHorizons}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => formatBRL(Math.round(v * 100))}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="noYield" name="Apenas Guardado" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="withYield" name={`Com projeção ${saveRefRate}% a.a.`} fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* ABA 2: Juros Compostos */}
      {tab === 'compound' && (
        <div className="space-y-6 animate-fade-in">
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <Input
                label="Capital inicial (R$)"
                value={initialCap}
                onChange={(e) => setInitialCap(e.target.value)}
              />
              <Input
                label="Aporte mensal (R$)"
                value={monthlyContrib}
                onChange={(e) => setMonthlyContrib(e.target.value)}
              />
              <div className="flex gap-2">
                <Input
                  label="Taxa (%)"
                  value={rateValue}
                  onChange={(e) => setRateValue(e.target.value)}
                />
                <Select
                  label="Base"
                  value={ratePeriod}
                  onChange={(e) => setRatePeriod(e.target.value as 'anual' | 'mensal')}
                >
                  <option value="anual">a.a.</option>
                  <option value="mensal">a.m.</option>
                </Select>
              </div>
              <div className="flex gap-2">
                <Input
                  label="Período"
                  type="number"
                  min={1}
                  max={50}
                  value={durationVal}
                  onChange={(e) => setDurationVal(e.target.value)}
                />
                <Select
                  label="Unidade"
                  value={durationUnit}
                  onChange={(e) => setDurationUnit(e.target.value as 'anos' | 'meses')}
                >
                  <option value="anos">Anos</option>
                  <option value="meses">Meses</option>
                </Select>
              </div>
              <Select
                label="Capitalização"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as CapitalizationFrequency)}
              >
                <option value="mensal">Mensal</option>
                <option value="trimestral">Trimestral</option>
                <option value="semestral">Semestral</option>
                <option value="anual">Anual</option>
              </Select>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
                <p className="text-xs font-medium text-slate-500">Total Investido (do seu bolso)</p>
                <p className="mt-1 tabular-nums text-2xl font-extrabold text-slate-900 dark:text-white">
                  {formatBRL(compoundResult.totalInvestedCents)}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50/70 p-4 dark:bg-emerald-950/30">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Juros Acumulados (projetados)
                </p>
                <p className="mt-1 tabular-nums text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  +{formatBRL(compoundResult.totalInterestCents)}
                </p>
              </div>
              <div className="rounded-2xl bg-blue-50/70 p-4 dark:bg-blue-950/30">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                  Patrimônio Final Projetado
                </p>
                <p className="mt-1 tabular-nums text-2xl font-extrabold text-blue-600 dark:text-blue-400">
                  {formatBRL(compoundResult.finalAmountCents)}
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
              Evolução do Patrimônio (Juros Compostos)
            </h3>
            <p className="mb-4 text-xs text-slate-500">
              Total investido versus patrimônio acumulado ao longo de {compoundMonths} meses
            </p>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartSchedule.map((p) => ({
                    label: p.label,
                    investido: fromCents(p.investedCents),
                    total: fromCents(p.totalCents),
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => formatBRL(Math.round(v * 100))}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="Patrimônio Final"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.22}
                    strokeWidth={2.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="investido"
                    name="Total Investido"
                    stroke="#2563EB"
                    fill="#2563EB"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Comparação de diferentes taxas */}
          <Card>
            <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
              Comparação de Cenários de Taxa
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {rateComparisons.map((c) => (
                <div
                  key={c.label}
                  className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <p className="text-xs font-semibold text-slate-500">{c.label}</p>
                  <p className="mt-1 tabular-nums text-xl font-extrabold text-slate-900 dark:text-white">
                    {formatBRL(c.res.finalAmountCents)}
                  </p>
                  <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                    Juros projetados: +{formatBRL(c.res.totalInterestCents)}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                <strong>Aviso importante:</strong> os cálculos acima são projeções matemáticas
                ilustrativas (sem descontar impostos ou inflação) e <strong>não representam garantia
                de rentabilidade futura</strong>.
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* ABA 3: Simulação de Compras */}
      {tab === 'purchase' && (
        <div className="space-y-6 animate-fade-in">
          <Card>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input
                label="O que deseja comprar?"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
              />
              <Input
                label="Preço de etiqueta (R$)"
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
              />
              <Input
                label="Desconto à vista (%)"
                value={cashDiscountPct}
                onChange={(e) => setCashDiscountPct(e.target.value)}
              />
              <Input
                label="Número de parcelas"
                type="number"
                min={1}
                max={48}
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(e.target.value)}
              />
              <Input
                label="Juros do parcelamento (% a.m.)"
                value={installmentMonthlyRate}
                onChange={(e) => setInstallmentMonthlyRate(e.target.value)}
                hint="Use 0 se for sem juros"
              />
              <Input
                label="Quanto consegue guardar por mês? (R$)"
                value={savePerMonthForItem}
                onChange={(e) => setSavePerMonthForItem(e.target.value)}
              />
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Opção 1: À vista */}
            <Card className="border-emerald-300/70">
              <Badge tone="success">1. Comprar à vista</Badge>
              <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                {formatBRL(purchaseAnalysis.cashPriceCents)}
              </h3>
              <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                Economia direta de {formatBRL(purchaseAnalysis.cashDiscountCents)} no desconto.
              </p>
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Ideal se você já possui o valor disponível sem mexer na sua reserva de emergência.
                Não compromete os meses futuros.
              </p>
            </Card>

            {/* Opção 2: Parcelado */}
            <Card className="border-amber-300/70">
              <Badge tone="warning">2. Comprar parcelado ({purchaseAnalysis.n}x)</Badge>
              <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                {purchaseAnalysis.n}x de {formatBRL(purchaseAnalysis.installmentCents)}
              </h3>
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                Total pago: {formatBRL(purchaseAnalysis.totalInstallmentCents)} (+
                {formatBRL(purchaseAnalysis.extraPaidVsCashCents)} vs à vista)
              </p>
              <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {purchaseAnalysis.userIncome > 0
                  ? `A parcela compromete ${formatPercent(purchaseAnalysis.installmentBudgetImpactPct)} da sua renda mensal durante ${purchaseAnalysis.n} meses.`
                  : `Compromete ${formatBRL(purchaseAnalysis.installmentCents)}/mês do seu orçamento por ${purchaseAnalysis.n} meses.`}
              </p>
            </Card>

            {/* Opção 3: Guardar antes */}
            <Card className="border-blue-300/70 bg-blue-50/30 dark:bg-blue-950/20">
              <Badge tone="info">3. Guardar antes de comprar</Badge>
              <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
                Em {purchaseAnalysis.monthsSaving}{' '}
                {purchaseAnalysis.monthsSaving === 1 ? 'mês' : 'meses'}
              </h3>
              <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400">
                Você evita pagar {formatBRL(purchaseAnalysis.extraPaidVsCashCents)} a mais + pode
                ganhar ~{formatBRL(purchaseAnalysis.yieldBonusCents)} (projeção 9% a.a.)!
              </p>
              <div className="mt-3 flex items-start gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                <span>
                  Guardando {formatBRL(parseBRLToCents(savePerMonthForItem))}/mês, você compra{' '}
                  <strong>{itemName}</strong> à vista com desconto e zero parcelas futuras.
                </span>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};
