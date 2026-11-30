import React, { useMemo, useState } from 'react';
import {
  Target,
  Plus,
  Pencil,
  Trash2,
  PiggyBank,
  Calculator,
  Calendar,
  Flag,
  CheckCircle2,
} from 'lucide-react';
import { useFinance } from '@/context/FinanceContext';
import { FinancialGoal, GoalPriority } from '@/types/finance';
import {
  formatBRL,
  formatCentsForInput,
  formatPercent,
  parseBRLToCents,
  percentage,
  sumCents,
} from '@/lib/money';
import { addMonthsToISO, formatDateBR, monthsBetween, todayISO } from '@/lib/date';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  ProgressBar,
  Select,
  StatCard,
} from '@/components/ui/Primitives';

const GOAL_TEMPLATES = [
  'Montar reserva de emergência',
  'Comprar um computador',
  'Comprar um celular',
  'Fazer uma viagem',
  'Comprar um carro',
  'Dar entrada em um imóvel',
  'Atingir patrimônio alvo',
];

export const GoalsPage: React.FC = () => {
  const { data, addGoal, updateGoal, deleteGoal, contributeToGoal } = useFinance();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<FinancialGoal | null>(null);
  const [contribGoal, setContribGoal] = useState<FinancialGoal | null>(null);

  // Form Meta
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Objetivo');
  const [target, setTarget] = useState('');
  const [current, setCurrent] = useState('');
  const [startDate, setStartDate] = useState(todayISO());
  const [deadlineDate, setDeadlineDate] = useState(addMonthsToISO(todayISO(), 12));
  const [priority, setPriority] = useState<GoalPriority>('alta');
  const [formError, setFormError] = useState('');

  // Form Aporte
  const [contribAmount, setContribAmount] = useState('');
  const [contribDate, setContribDate] = useState(todayISO());
  const [contribNote, setContribNote] = useState('');

  // Simulador "Se você guardar R$ X por mês..."
  const [simGoalId, setSimGoalId] = useState<string>('');
  const [simMonthlyInput, setSimMonthlyInput] = useState('500,00');

  const goals = data?.goals || [];
  const selectedSimGoal = useMemo(
    () => goals.find((g) => g.id === simGoalId) || goals[0] || null,
    [goals, simGoalId]
  );

  if (!data) return null;

  const totalTarget = sumCents(goals.map((g) => g.targetCents));
  const totalCurrent = sumCents(goals.map((g) => g.currentCents));
  const overallPct = percentage(totalCurrent, totalTarget);

  const openCreate = (presetName = '') => {
    setEditingGoal(null);
    setName(presetName);
    setDescription('');
    setCategory('Objetivo');
    setTarget('');
    setCurrent('0,00');
    setStartDate(todayISO());
    setDeadlineDate(addMonthsToISO(todayISO(), 12));
    setPriority('alta');
    setFormError('');
    setGoalModalOpen(true);
  };

  const openEdit = (g: FinancialGoal) => {
    setEditingGoal(g);
    setName(g.name);
    setDescription(g.description);
    setCategory(g.category);
    setTarget(formatCentsForInput(g.targetCents));
    setCurrent(formatCentsForInput(g.currentCents));
    setStartDate(g.startDate);
    setDeadlineDate(g.deadlineDate);
    setPriority(g.priority);
    setFormError('');
    setGoalModalOpen(true);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const targetCents = parseBRLToCents(target);
    const currentCents = parseBRLToCents(current);

    if (name.trim().length < 2) {
      setFormError('Informe um nome para a meta.');
      return;
    }
    if (targetCents <= 0) {
      setFormError('O valor desejado precisa ser maior que R$ 0,00.');
      return;
    }
    if (!deadlineDate || deadlineDate < startDate) {
      setFormError('O prazo desejado deve ser igual ou posterior à data de início.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: description.trim(),
      category: category.trim() || 'Objetivo',
      targetCents,
      currentCents: Math.max(0, currentCents),
      startDate,
      deadlineDate,
      priority,
    };

    if (editingGoal) {
      updateGoal(editingGoal.id, payload);
    } else {
      addGoal(payload);
    }
    setGoalModalOpen(false);
  };

  const handleConfirmContrib = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const cents = parseBRLToCents(contribAmount);
    if (cents <= 0) return;
    contributeToGoal(contribGoal.id, cents, contribDate, contribNote.trim());
    setContribGoal(null);
    setContribAmount('');
    setContribNote('');
  };

  // Cenários do Simulador
  const simBaseMonthlyCents = Math.max(100, parseBRLToCents(simMonthlyInput));
  const simScenarios = selectedSimGoal
    ? [
        {
          label: 'Cenário Conservador (-25%)',
          monthlyCents: Math.max(100, Math.round(simBaseMonthlyCents * 0.75)),
          tone: 'neutral' as const,
        },
        {
          label: 'Seu Aporte Simulado',
          monthlyCents: simBaseMonthlyCents,
          tone: 'info' as const,
        },
        {
          label: 'Cenário Acelerado (+35%)',
          monthlyCents: Math.round(simBaseMonthlyCents * 1.35),
          tone: 'success' as const,
        },
      ].map((sc) => {
        const remaining = Math.max(0, selectedSimGoal.targetCents - selectedSimGoal.currentCents);
        const months = remaining === 0 ? 0 : Math.ceil(remaining / sc.monthlyCents);
        const estimatedDate = addMonthsToISO(todayISO(), months);
        return { ...sc, months, estimatedDate, remaining };
      })
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Metas Financeiras
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Transforme sonhos em planos mensais concretos e simule diferentes ritmos de economia.
          </p>
        </div>
        <Button size="sm" onClick={() => openCreate()}>
          <Plus className="h-4 w-4" />
          Nova Meta
        </Button>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Acumulado em Metas"
          value={formatBRL(totalCurrent)}
          subtitle={totalTarget > 0 ? `De ${formatBRL(totalTarget)} desejados` : 'Nenhuma meta criada'}
          icon={<PiggyBank className="h-5 w-5" />}
          tone={totalCurrent > 0 ? 'positive' : 'default'}
        />
        <StatCard
          title="Progresso Médio Geral"
          value={totalTarget > 0 ? formatPercent(overallPct) : '—'}
          subtitle={
            totalTarget > 0
              ? `Faltam ${formatBRL(Math.max(0, totalTarget - totalCurrent))}`
              : 'Crie uma meta para acompanhar'
          }
          icon={<Target className="h-5 w-5" />}
          tone={totalTarget > 0 ? 'info' : 'default'}
        />
        <StatCard
          title="Metas Ativas"
          value={String(goals.length)}
          subtitle={`${goals.filter((g) => g.currentCents >= g.targetCents).length} concluída(s)`}
          icon={<Flag className="h-5 w-5" />}
          tone="default"
        />
      </div>

      {/* Lista de Metas */}
      {goals.length === 0 ? (
        <EmptyState
          icon={<Target className="h-6 w-6" />}
          title="Que tal começar definindo seu primeiro objetivo financeiro?"
          description="Crie uma meta com valor desejado e prazo para descobrir exatamente quanto guardar por mês."
          action={
            <div className="flex flex-col items-center gap-3">
              <Button onClick={() => openCreate()}>
                <Plus className="h-4 w-4" />
                Criar primeira meta
              </Button>
              <div className="flex flex-wrap justify-center gap-2">
                {GOAL_TEMPLATES.slice(0, 4).map((tpl) => (
                  <Button key={tpl} variant="outline" size="sm" onClick={() => openCreate(tpl)}>
                    + {tpl}
                  </Button>
                ))}
              </div>
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {goals.map((g) => {
            const pct = percentage(g.currentCents, g.targetCents);
            const remaining = Math.max(0, g.targetCents - g.currentCents);
            const monthsLeft = Math.max(1, monthsBetween(todayISO(), g.deadlineDate));
            const monthlyNeeded = remaining === 0 ? 0 : Math.ceil(remaining / monthsLeft);
            const done = g.currentCents >= g.targetCents;

            const priorityBadge =
              g.priority === 'alta' ? (
                <Badge tone="danger">Prioridade Alta</Badge>
              ) : g.priority === 'media' ? (
                <Badge tone="warning">Prioridade Média</Badge>
              ) : (
                <Badge tone="neutral">Prioridade Baixa</Badge>
              );

            return (
              <Card key={g.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {g.name}
                        </h3>
                        {done ? <Badge tone="success">Meta atingida!</Badge> : priorityBadge}
                      </div>
                      {g.description && (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {g.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(g)}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                        title="Editar meta"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteGoal(g.id)}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                        title="Excluir meta"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-end justify-between text-xs">
                      <span className="tabular-nums text-base font-bold text-emerald-600 dark:text-emerald-400">
                        {formatBRL(g.currentCents)}
                      </span>
                      <span className="tabular-nums text-slate-500">
                        Meta: <strong>{formatBRL(g.targetCents)}</strong> ({formatPercent(pct)})
                      </span>
                    </div>
                    <ProgressBar percent={pct} tone={done ? 'success' : 'primary'} />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                      <p className="text-slate-400">Restante</p>
                      <p className="mt-0.5 tabular-nums font-bold text-slate-800 dark:text-slate-100">
                        {formatBRL(remaining)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                      <p className="text-slate-400">Meses restantes</p>
                      <p className="mt-0.5 tabular-nums font-bold text-slate-800 dark:text-slate-100">
                        {done ? '0' : `${monthsLeft}m`}
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50/70 p-2.5 dark:bg-blue-950/30">
                      <p className="text-blue-600 dark:text-blue-300">Guardar / mês</p>
                      <p className="mt-0.5 tabular-nums font-bold text-blue-700 dark:text-blue-300">
                        {formatBRL(monthlyNeeded)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
                      <p className="text-slate-400">Prazo alvo</p>
                      <p className="mt-0.5 tabular-nums font-bold text-slate-800 dark:text-slate-100">
                        {formatDateBR(g.deadlineDate)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    Início: {formatDateBR(g.startDate)}
                  </span>
                  <Button
                    size="sm"
                    variant={done ? 'secondary' : 'success'}
                    onClick={() => {
                      setContribGoal(g);
                      setContribAmount(monthlyNeeded > 0 ? formatCentsForInput(monthlyNeeded) : '');
                      setContribDate(todayISO());
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Registrar aporte
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Simulador de Cenários de Contribuição Mensal */}
      {selectedSimGoal && (
        <Card>
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Simulador de Meta — "Se você guardar R$ X por mês, quando alcançará sua meta?"
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare cenários de contribuição mensal para antecipar sua conquista.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select
              label="Escolha a meta para simular"
              value={selectedSimGoal.id}
              onChange={(e) => setSimGoalId(e.target.value)}
            >
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} (falta {formatBRL(Math.max(0, g.targetCents - g.currentCents))})
                </option>
              ))}
            </Select>

            <Input
              label="Quanto pretende guardar por mês? (R$)"
              value={simMonthlyInput}
              onChange={(e) => setSimMonthlyInput(e.target.value)}
              placeholder="500,00"
            />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
            {simScenarios.map((sc) => (
              <div
                key={sc.label}
                className={`rounded-2xl border p-4 ${
                  sc.tone === 'info'
                    ? 'border-blue-300 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30'
                    : sc.tone === 'success'
                    ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-800/40'
                }`}
              >
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {sc.label}
                </p>
                <p className="mt-1 tabular-nums text-xl font-extrabold text-slate-900 dark:text-white">
                  {formatBRL(sc.monthlyCents)}
                  <span className="text-xs font-normal text-slate-500"> /mês</span>
                </p>
                <div className="mt-3 space-y-1 text-xs">
                  {sc.remaining === 0 ? (
                    <p className="flex items-center gap-1 font-semibold text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" /> Meta já alcançada!
                    </p>
                  ) : (
                    <>
                      <p className="text-slate-600 dark:text-slate-300">
                        Tempo estimado: <strong>{sc.months} {sc.months === 1 ? 'mês' : 'meses'}</strong>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Previsão de conclusão: <strong>{formatDateBR(sc.estimatedDate)}</strong>
                      </p>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal Criar / Editar Meta */}
      <Modal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? 'Editar Meta Financeira' : 'Nova Meta Financeira'}
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <Input
            label="Nome da meta"
            placeholder="Ex: Comprar um computador, Viagem, Reserva..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Input
            label="Descrição"
            placeholder="Por que esse objetivo é importante para você?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Valor desejado (R$)"
              placeholder="5.000,00"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              required
            />
            <Input
              label="Valor já acumulado (R$)"
              placeholder="0,00"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Data de início"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <Input
              label="Prazo desejado"
              type="date"
              value={deadlineDate}
              onChange={(e) => setDeadlineDate(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Prioridade"
              value={priority}
              onChange={(e) => setPriority(e.target.value as GoalPriority)}
            >
              <option value="alta">Alta</option>
              <option value="media">Média</option>
              <option value="baixa">Baixa</option>
            </Select>
            <Input
              label="Categoria do objetivo"
              placeholder="Ex: Tecnologia, Viagem, Imóvel"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </div>

          {formError && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setGoalModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">{editingGoal ? 'Salvar alterações' : 'Criar meta'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Aporte em Meta */}
      <Modal
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={`Registrar aporte — ${contribGoal?.name || ''}`}
      >
        <form onSubmit={handleConfirmContrib} className="space-y-4">
          <Input
            label="Valor do aporte (R$)"
            placeholder="300,00"
            value={contribAmount}
            onChange={(e) => setContribAmount(e.target.value)}
            required
          />
          <Input
            label="Data"
            type="date"
            value={contribDate}
            onChange={(e) => setContribDate(e.target.value)}
            required
          />
          <Input
            label="Observação (opcional)"
            placeholder="Ex: Economia do mês, 13º salário..."
            value={contribNote}
            onChange={(e) => setContribNote(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setContribGoal(null)}>
              Cancelar
            </Button>
            <Button type="submit" variant="success">
              Confirmar aporte
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
