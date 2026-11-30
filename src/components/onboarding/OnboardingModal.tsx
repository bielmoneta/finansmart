import React, { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Sparkles, SkipForward } from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { Button, Input, Select } from '@/components/ui/Primitives';
import { parseBRLToCents, formatBRL } from '@/lib/money';
import { currentMonthKey, todayISO, addMonthsToISO } from '@/lib/date';
import { generateId } from '@/services/storage';
import { AssetClass } from '@/types/finance';

const COMMON_OBJECTIVES = [
  'Montar reserva de emergência',
  'Sair das dívidas e organizar gastos',
  'Economizar todo mês',
  'Comprar computador ou celular à vista',
  'Fazer uma viagem',
  'Investir e construir patrimônio',
  'Dar entrada em um imóvel ou veículo',
];

export const OnboardingModal: React.FC = () => {
  const { data, updateData, showToast } = useFinance();
  const [step, setStep] = useState(0);

  // Passo 1: Renda & Saldo
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [currentBalance, setCurrentBalance] = useState('');

  // Passo 2: Despesas fixas & variáveis estimadas
  const [fixedExpenses, setFixedExpenses] = useState('');
  const [variableExpenses, setVariableExpenses] = useState('');

  // Passo 3: Investimentos & Reserva
  const [existingInvestments, setExistingInvestments] = useState('');
  const [existingInvClass, setExistingInvClass] = useState<AssetClass>('renda_fixa');
  const [currentReserve, setCurrentReserve] = useState('');
  const [reserveMonths, setReserveMonths] = useState<3 | 6 | 9 | 12>(6);

  // Passo 4: Objetivos
  const [selectedObjectives, setSelectedObjectives] = useState<string[]>([]);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  if (!data || data.profile.onboardingCompleted) {
    return null;
  }

  const toggleObjective = (obj: string) => {
    setSelectedObjectives((prev) =>
      prev.includes(obj) ? prev.filter((item) => item !== obj) : [...prev, obj]
    );
  };

  const finishOnboarding = (skippedAll = false) => {
    const today = todayISO();
    const month = currentMonthKey();

    if (skippedAll) {
      updateData((prev) => ({
        ...prev,
        profile: { ...prev.profile, onboardingCompleted: true },
      }));
      showToast({
        type: 'info',
        title: 'Configuração inicial pulada',
        description: 'Você pode preencher seus dados quando desejar em Configurações ou nos módulos.',
      });
      return;
    }

    const incomeCents = parseBRLToCents(monthlyIncome);
    const balanceCents = parseBRLToCents(currentBalance);
    const fixedCents = parseBRLToCents(fixedExpenses);
    const variableCents = parseBRLToCents(variableExpenses);
    const invCents = parseBRLToCents(existingInvestments);
    const reserveCents = parseBRLToCents(currentReserve);
    const goalTargetCents = parseBRLToCents(goalTarget);

    updateData((prev) => {
      const nextTransactions = [...prev.transactions];
      const nextBudgets = { ...prev.budgets };
      const nextInvestments = [...prev.investments];
      const nextGoals = [...prev.goals];

      if (incomeCents > 0) {
        nextTransactions.push({
          id: generateId('tx'),
          type: 'income',
          description: 'Renda mensal principal',
          amountCents: incomeCents,
          category: 'Salário',
          date: today,
          recurrence: 'mensal',
          notes: 'Cadastrada no assistente inicial',
          createdAt: new Date().toISOString(),
        });
      }

      if (fixedCents > 0 || variableCents > 0) {
        const overall = fixedCents + variableCents;
        nextBudgets[month] = {
          month,
          overallLimitCents: overall,
          categoryLimits: {
            ...(fixedCents > 0
              ? {
                  Moradia: Math.round(fixedCents * 0.55),
                  'Contas e serviços': Math.round(fixedCents * 0.25),
                  Transporte: Math.round(fixedCents * 0.2),
                }
              : {}),
            ...(variableCents > 0
              ? {
                  Alimentação: Math.round(variableCents * 0.5),
                  Lazer: Math.round(variableCents * 0.25),
                  'Compras pessoais': Math.round(variableCents * 0.25),
                }
              : {}),
          },
        };
      }

      if (invCents > 0) {
        nextInvestments.push({
          id: generateId('inv'),
          name: 'Carteira Inicial Informada',
          assetClass: existingInvClass,
          quantity: 1,
          averagePriceCents: invCents,
          investedCents: invCents,
          currentValueCents: invCents,
          lastManualUpdate: today,
          applicationDate: today,
          notes: 'Valor informado no onboarding inicial',
          movements: [
            {
              id: generateId('im'),
              type: 'aporte',
              date: today,
              amountCents: invCents,
              note: 'Saldo inicial informado',
            },
          ],
        });
      }

      if (goalName.trim() && goalTargetCents > 0) {
        nextGoals.push({
          id: generateId('goal'),
          name: goalName.trim(),
          description: 'Meta criada na configuração inicial',
          targetCents: goalTargetCents,
          currentCents: 0,
          startDate: today,
          deadlineDate: addMonthsToISO(today, 12),
          priority: 'alta',
          category: 'Objetivo',
          contributions: [],
        });
      }

      const essentialEstimate = fixedCents > 0 ? fixedCents : Math.round(incomeCents * 0.55);

      return {
        ...prev,
        profile: {
          ...prev.profile,
          monthlyIncomeCents: incomeCents,
          initialBalanceCents: balanceCents,
          financialObjectives: selectedObjectives,
          onboardingCompleted: true,
        },
        transactions: nextTransactions,
        budgets: nextBudgets,
        investments: nextInvestments,
        goals: nextGoals,
        emergencyReserve: {
          ...prev.emergencyReserve,
          monthlyEssentialExpensesCents: essentialEstimate,
          coverageMonths: reserveMonths,
          currentReserveCents: reserveCents,
          plannedMonthlyContributionCents: Math.max(
            0,
            Math.round((incomeCents - fixedCents - variableCents) * 0.5)
          ),
          history:
            reserveCents > 0
              ? [
                  {
                    id: generateId('er'),
                    date: today,
                    type: 'aporte',
                    amountCents: reserveCents,
                    note: 'Saldo inicial da reserva',
                  },
                ]
              : [],
        },
      };
    });

    showToast({
      type: 'success',
      title: 'Tudo pronto no seu FinanSmart!',
      description: 'Suas informações reais já estão configuradas e salvas.',
    });
  };

  const steps = [
    { title: 'Renda e Saldo', desc: 'Ponto de partida real' },
    { title: 'Gastos Estimados', desc: 'Fixos e variáveis' },
    { title: 'Reserva e Patrimônio', desc: 'Segurança e ativos' },
    { title: 'Objetivos', desc: 'Onde quer chegar' },
  ];

  const estReserveTarget =
    (parseBRLToCents(fixedExpenses) || Math.round(parseBRLToCents(monthlyIncome) * 0.55)) *
    reserveMonths;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Configuração inicial FinanSmart"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="border-b border-slate-200 bg-gradient-to-r from-blue-600/5 via-emerald-500/5 to-transparent px-6 py-5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Bem-vindo(a), {data.profile.name}!
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure suas finanças reais em menos de 2 minutos (todas as etapas são opcionais).
                </p>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => finishOnboarding(true)}>
              <SkipForward className="h-4 w-4" />
              Pular tudo
            </Button>
          </div>

          {/* Stepper */}
          <div className="mt-5 grid grid-cols-4 gap-2">
            {steps.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStep(idx)}
                className={`cursor-pointer rounded-xl border p-2 text-left transition-all ${
                  idx === step
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/15'
                    : idx < step
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {idx < step ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                        idx === step
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  )}
                  <span className="truncate text-slate-800 dark:text-slate-200">{s.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {step === 0 && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                1. Qual é a sua renda mensal e saldo disponível hoje?
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Esses valores ajudam a calcular seu comprometimento de renda e saldo inicial sem
                nenhum dado inventado.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Renda mensal líquida (R$)"
                  placeholder="Ex: 3.500,00"
                  value={monthlyIncome}
                  onChange={(e) => setMonthlyIncome(e.target.value)}
                  hint="Salário, estágio, bolsa ou média mensal"
                />
                <Input
                  label="Saldo disponível atualmente (R$)"
                  placeholder="Ex: 1.200,00"
                  value={currentBalance}
                  onChange={(e) => setCurrentBalance(e.target.value)}
                  hint="Dinheiro em conta corrente ou carteira"
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                2. Quanto você estima gastar por mês?
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Usaremos essas estimativas para sugerir seu primeiro orçamento mensal e calcular a
                base da sua reserva de emergência.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Despesas fixas mensais (R$)"
                  placeholder="Ex: 1.800,00"
                  value={fixedExpenses}
                  onChange={(e) => setFixedExpenses(e.target.value)}
                  hint="Aluguel, contas, faculdade, plano de saúde..."
                />
                <Input
                  label="Despesas variáveis estimadas (R$)"
                  placeholder="Ex: 900,00"
                  value={variableExpenses}
                  onChange={(e) => setVariableExpenses(e.target.value)}
                  hint="Alimentação, lazer, compras, delivery..."
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                3. Reserva de emergência e investimentos existentes
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Separamos sua reserva de liquidez imediata dos demais investimentos da sua carteira.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Valor atual da reserva de emergência (R$)"
                  placeholder="Ex: 2.500,00"
                  value={currentReserve}
                  onChange={(e) => setCurrentReserve(e.target.value)}
                />
                <Select
                  label="Meses de cobertura desejados"
                  value={reserveMonths}
                  onChange={(e) => setReserveMonths(Number(e.target.value) as 3 | 6 | 9 | 12)}
                >
                  <option value={3}>3 meses</option>
                  <option value={6}>6 meses (Recomendado)</option>
                  <option value={9}>9 meses</option>
                  <option value={12}>12 meses</option>
                </Select>
              </div>
              {estReserveTarget > 0 && (
                <div className="rounded-xl bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:bg-blue-500/15 dark:text-blue-200">
                  Meta inicial estimada da reserva ({reserveMonths} meses):{' '}
                  <strong>{formatBRL(estReserveTarget)}</strong>
                </div>
              )}

              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <Input
                  label="Outros investimentos existentes (R$)"
                  placeholder="Ex: 5.000,00 (opcional)"
                  value={existingInvestments}
                  onChange={(e) => setExistingInvestments(e.target.value)}
                />
                <Select
                  label="Classe principal"
                  value={existingInvClass}
                  onChange={(e) => setExistingInvClass(e.target.value as AssetClass)}
                >
                  <option value="renda_fixa">Renda Fixa</option>
                  <option value="tesouro_direto">Tesouro Direto</option>
                  <option value="acoes">Ações</option>
                  <option value="fiis">Fundos Imobiliários (FIIs)</option>
                  <option value="etfs">ETFs</option>
                  <option value="criptomoedas">Criptomoedas</option>
                  <option value="outros">Outros</option>
                </Select>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4 animate-fade-in">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                4. Quais são seus objetivos financeiros?
              </h3>
              <div className="flex flex-wrap gap-2">
                {COMMON_OBJECTIVES.map((obj) => {
                  const active = selectedObjectives.includes(obj);
                  return (
                    <button
                      key={obj}
                      type="button"
                      onClick={() => toggleObjective(obj)}
                      className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {obj}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Deseja já cadastrar sua primeira meta financeira? (opcional)
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Nome da meta"
                    placeholder="Ex: Comprar um notebook"
                    value={goalName}
                    onChange={(e) => setGoalName(e.target.value)}
                  />
                  <Input
                    label="Valor desejado (R$)"
                    placeholder="Ex: 4.500,00"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-6 py-4 dark:border-slate-800">
          <Button
            variant="ghost"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
            Voltar
          </Button>
          <div className="flex items-center gap-2">
            {step < steps.length - 1 ? (
              <>
                <Button variant="ghost" onClick={() => setStep((s) => s + 1)}>
                  Pular etapa
                </Button>
                <Button onClick={() => setStep((s) => s + 1)}>
                  Próximo
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <Button variant="success" onClick={() => finishOnboarding(false)}>
                <CheckCircle2 className="h-4 w-4" />
                Concluir e abrir painel
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
