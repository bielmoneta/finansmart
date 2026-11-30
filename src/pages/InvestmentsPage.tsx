import React, { useMemo, useState } from 'react';
import {
  TrendingUp,
  Plus,
  Pencil,
  Trash2,
  Coins,
  ArrowUpRight,
  ArrowDownRight,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from 'recharts';
import { useFinance } from '@/context/FinanceContext';
import {
  ASSET_CLASS_COLORS,
  ASSET_CLASS_LABELS,
  AssetClass,
  InvestmentAsset,
} from '@/types/finance';
import {
  formatBRL,
  formatCentsForInput,
  formatPercent,
  fromCents,
  parseBRLToCents,
  percentage,
  sumCents,
} from '@/lib/money';
import { formatDateBR, todayISO } from '@/lib/date';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatCard,
} from '@/components/ui/Primitives';

export const InvestmentsPage: React.FC = () => {
  const {
    data,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    addInvestmentMovement,
  } = useFinance();

  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<InvestmentAsset | null>(null);

  // Form Novo/Editar Ativo
  const [name, setName] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClass>('renda_fixa');
  const [quantity, setQuantity] = useState('1');
  const [avgPrice, setAvgPrice] = useState('');
  const [invested, setInvested] = useState('');
  const [currentVal, setCurrentVal] = useState('');
  const [appDate, setAppDate] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Modal Movimentação (Aporte / Retirada / Dividendo)
  const [movAsset, setMovAsset] = useState<InvestmentAsset | null>(null);
  const [movType, setMovType] = useState<'aporte' | 'retirada' | 'dividendo'>('aporte');
  const [movAmount, setMovAmount] = useState('');
  const [movQty, setMovQty] = useState('');
  const [movDate, setMovDate] = useState(todayISO());
  const [movNote, setMovNote] = useState('');

  const assets = data?.investments || [];

  const summary = useMemo(() => {
    const totalInvested = sumCents(assets.map((a) => a.investedCents));
    const totalCurrent = sumCents(assets.map((a) => a.currentValueCents));
    const gainCents = totalCurrent - totalInvested;
    const gainPct = totalInvested > 0 ? percentage(gainCents, totalInvested) : 0;

    const allMovements = assets
      .flatMap((a) =>
        a.movements.map((m) => ({
          ...m,
          assetName: a.name,
          assetClass: a.assetClass,
        }))
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    const totalDividends = sumCents(
      allMovements.filter((m) => m.type === 'dividendo').map((m) => m.amountCents)
    );

    const byClassMap = new Map<AssetClass, { invested: number; current: number }>();
    for (const a of assets) {
      const prev = byClassMap.get(a.assetClass) || { invested: 0, current: 0 };
      byClassMap.set(a.assetClass, {
        invested: prev.invested + a.investedCents,
        current: prev.current + a.currentValueCents,
      });
    }

    const byClass = Array.from(byClassMap.entries())
      .map(([cls, vals]) => ({
        assetClass: cls,
        label: ASSET_CLASS_LABELS[cls],
        investedCents: vals.invested,
        currentCents: vals.current,
        invested: fromCents(vals.invested),
        current: fromCents(vals.current),
        sharePct: percentage(vals.current, totalCurrent),
        color: ASSET_CLASS_COLORS[cls],
      }))
      .sort((a, b) => b.currentCents - a.currentCents);

    return { totalInvested, totalCurrent, gainCents, gainPct, totalDividends, byClass, allMovements };
  }, [assets]);

  if (!data) return null;

  const openCreate = () => {
    setEditingAsset(null);
    setName('');
    setAssetClass('renda_fixa');
    setQuantity('1');
    setAvgPrice('');
    setInvested('');
    setCurrentVal('');
    setAppDate(todayISO());
    setNotes('');
    setFormError('');
    setAssetModalOpen(true);
  };

  const openEdit = (a: InvestmentAsset) => {
    setEditingAsset(a);
    setName(a.name);
    setAssetClass(a.assetClass);
    setQuantity(String(a.quantity));
    setAvgPrice(formatCentsForInput(a.averagePriceCents));
    setInvested(formatCentsForInput(a.investedCents));
    setCurrentVal(formatCentsForInput(a.currentValueCents));
    setAppDate(a.applicationDate);
    setNotes(a.notes || '');
    setFormError('');
    setAssetModalOpen(true);
  };

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const qtyNum = Number(quantity.replace(',', '.')) || 0;
    const avgCents = parseBRLToCents(avgPrice);
    let investedCents = parseBRLToCents(invested);
    if (investedCents <= 0 && qtyNum > 0 && avgCents > 0) {
      investedCents = Math.round(qtyNum * avgCents);
    }
    const currentCents = parseBRLToCents(currentVal) || investedCents;

    if (name.trim().length < 2) {
      setFormError('Informe o nome ou ticker do ativo.');
      return;
    }
    if (investedCents <= 0 && currentCents <= 0) {
      setFormError('Informe o valor investido ou valor atual do ativo.');
      return;
    }

    const computedAvg =
      avgCents > 0 ? avgCents : qtyNum > 0 ? Math.round(investedCents / qtyNum) : investedCents;

    const payload = {
      name: name.trim(),
      assetClass,
      quantity: qtyNum > 0 ? qtyNum : 1,
      averagePriceCents: computedAvg,
      investedCents,
      currentValueCents: currentCents,
      lastManualUpdate: todayISO(),
      applicationDate: appDate,
      notes: notes.trim(),
    };

    if (editingAsset) {
      updateInvestment(editingAsset.id, payload);
    } else {
      addInvestment(payload);
    }
    setAssetModalOpen(false);
  };

  const handleConfirmMov = (e: React.FormEvent) => {
    e.preventDefault();
    if (!movAsset) return;
    const cents = parseBRLToCents(movAmount);
    if (cents <= 0) return;
    const qty = movQty ? Number(movQty.replace(',', '.')) : undefined;
    addInvestmentMovement(movAsset.id, {
      type: movType,
      date: movDate,
      amountCents: cents,
      quantity: qty && qty > 0 ? qty : undefined,
      unitPriceCents: qty && qty > 0 ? Math.round(cents / qty) : undefined,
      note: movNote.trim(),
    });
    setMovAsset(null);
    setMovAmount('');
    setMovQty('');
    setMovNote('');
  };

  const tooltipStyle = {
    backgroundColor: data.profile.theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: data.profile.theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Investimentos e Patrimônio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Acompanhe alocação por classe, aportes, retiradas, dividendos e evolução patrimonial.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Novo Investimento
        </Button>
      </div>

      {/* Aviso transparente sobre atualização manual (requisito explícito) */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <p>
          <strong>Valores informados manualmente pelo usuário:</strong> o FinanSmart não inventa
          cotações de mercado nem rentabilidades futuras. Utilize o botão de atualização em cada
          ativo para refletir o saldo real da sua corretora ou banco.
        </p>
      </div>

      {/* KPIs da Carteira */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Valor Atual da Carteira"
          value={formatBRL(summary.totalCurrent)}
          subtitle={
            assets.length > 0
              ? `${assets.length} ativo(s) — valores manuais`
              : 'Nenhum investimento cadastrado'
          }
          icon={<TrendingUp className="h-5 w-5" />}
          tone={summary.totalCurrent > 0 ? 'info' : 'default'}
        />
        <StatCard
          title="Total Investido (Custo)"
          value={formatBRL(summary.totalInvested)}
          subtitle="Soma dos aportes líquidos"
          icon={<ArrowUpRight className="h-5 w-5" />}
          tone="default"
        />
        <StatCard
          title="Rentabilidade Acumulada"
          value={
            summary.totalInvested === 0
              ? formatBRL(0)
              : formatBRL(summary.gainCents, { showSign: true })
          }
          subtitle={
            summary.totalInvested > 0
              ? `${summary.gainPct >= 0 ? '+' : ''}${formatPercent(summary.gainPct)} sobre valor aplicado`
              : 'Cadastre ativos para acompanhar'
          }
          icon={
            summary.gainCents >= 0 ? (
              <ArrowUpRight className="h-5 w-5" />
            ) : (
              <ArrowDownRight className="h-5 w-5" />
            )
          }
          tone={
            summary.totalInvested === 0
              ? 'default'
              : summary.gainCents >= 0
              ? 'positive'
              : 'negative'
          }
        />
        <StatCard
          title="Dividendos e Rendimentos"
          value={formatBRL(summary.totalDividends)}
          subtitle="Proventos recebidos informados"
          icon={<Coins className="h-5 w-5" />}
          tone={summary.totalDividends > 0 ? 'positive' : 'default'}
        />
      </div>

      {/* Gráficos da Carteira */}
      {assets.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
              Distribuição por Classe de Ativo
            </h3>
            <p className="mb-4 text-xs text-slate-500">Alocação atual baseada nos valores informados</p>
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.byClass}
                      dataKey="current"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                    >
                      {summary.byClass.map((entry) => (
                        <Cell key={entry.assetClass} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value: number) => formatBRL(Math.round(value * 100))}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5">
                {summary.byClass.map((cls) => (
                  <div key={cls.assetClass} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: cls.color }}
                      />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {cls.label}
                      </span>
                    </div>
                    <div className="tabular-nums text-right">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {formatPercent(cls.sharePct)}
                      </span>
                      <span className="ml-1.5 text-slate-400">{formatBRL(cls.currentCents)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-1 text-base font-bold text-slate-900 dark:text-white">
              Valor Investido x Valor Atual
            </h3>
            <p className="mb-4 text-xs text-slate-500">Comparação por classe de ativo</p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.byClass} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.18} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) => `R$ ${Number(v).toLocaleString('pt-BR')}`}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: number) => formatBRL(Math.round(value * 100))}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="invested" name="Valor Investido" fill="#64748B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="current" name="Valor Atual (Manual)" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* Tabela de Ativos */}
      <Card padding="none">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Carteira de Ativos
          </h3>
        </div>
        {assets.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<TrendingUp className="h-6 w-6" />}
              title="Você ainda não possui investimentos cadastrados."
              description="Cadastre seus ativos de renda fixa, Tesouro Direto, ações, FIIs, ETFs ou outros para acompanhar sua evolução patrimonial."
              action={
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Cadastrar investimento
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/50">
                  <th className="px-4 py-3">Ativo / Classe</th>
                  <th className="px-4 py-3 text-right">Qtd / P. Médio</th>
                  <th className="px-4 py-3 text-right">Investido</th>
                  <th className="px-4 py-3 text-right">Valor Atual</th>
                  <th className="px-4 py-3 text-right">Rentabilidade</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assets.map((a) => {
                  const diff = a.currentValueCents - a.investedCents;
                  const pct = a.investedCents > 0 ? percentage(diff, a.investedCents) : 0;
                  const divs = sumCents(
                    a.movements.filter((m) => m.type === 'dividendo').map((m) => m.amountCents)
                  );
                  return (
                    <tr key={a.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-900 dark:text-white">{a.name}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone="info">{ASSET_CLASS_LABELS[a.assetClass]}</Badge>
                          <span className="text-[11px] text-slate-400">
                            Atualizado em {formatDateBR(a.lastManualUpdate)} (manual)
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {a.quantity} un.
                        </div>
                        <div className="text-slate-400">PM {formatBRL(a.averagePriceCents)}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-medium">
                        {formatBRL(a.investedCents)}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-bold text-slate-900 dark:text-white">
                        {formatBRL(a.currentValueCents)}
                        {divs > 0 && (
                          <div className="text-[11px] font-medium text-emerald-600">
                            +{formatBRL(divs)} prov.
                          </div>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right tabular-nums font-bold ${
                          diff >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        <div>{formatBRL(diff, { showSign: true })}</div>
                        <div className="text-xs">
                          {pct >= 0 ? '+' : ''}
                          {formatPercent(pct)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setMovAsset(a);
                              setMovType('aporte');
                              setMovAmount('');
                              setMovQty('');
                              setMovDate(todayISO());
                            }}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Movimentar
                          </Button>
                          <button
                            type="button"
                            onClick={() => openEdit(a)}
                            title="Atualizar valor manual / Editar"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteInvestment(a.id)}
                            title="Excluir ativo"
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Histórico de Aportes, Retiradas e Dividendos */}
      {summary.allMovements.length > 0 && (
        <Card>
          <h3 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
            Histórico de Aportes, Retiradas e Rendimentos
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {summary.allMovements.slice(0, 12).map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {m.assetName}
                    </span>
                    <Badge
                      tone={
                        m.type === 'dividendo'
                          ? 'success'
                          : m.type === 'aporte'
                          ? 'info'
                          : 'danger'
                      }
                    >
                      {m.type === 'dividendo'
                        ? 'Dividendo / Rendimento'
                        : m.type === 'aporte'
                        ? 'Aporte'
                        : 'Retirada'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    {formatDateBR(m.date)} {m.note ? `• ${m.note}` : ''}
                  </p>
                </div>
                <span
                  className={`tabular-nums font-bold ${
                    m.type === 'retirada'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {m.type === 'retirada' ? '-' : '+'}
                  {formatBRL(m.amountCents)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Modal Criar/Editar Ativo */}
      <Modal
        open={assetModalOpen}
        onClose={() => setAssetModalOpen(false)}
        title={editingAsset ? 'Editar / Atualizar Valor do Ativo' : 'Novo Investimento'}
        subtitle="Informe valores reais conforme sua instituição financeira."
      >
        <form onSubmit={handleSaveAsset} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nome ou Ticker"
              placeholder="Ex: Tesouro Selic, ITUB4, HGLG11"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Select
              label="Classe de ativo"
              value={assetClass}
              onChange={(e) => setAssetClass(e.target.value as AssetClass)}
            >
              {Object.entries(ASSET_CLASS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Quantidade"
              placeholder="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <Input
              label="Preço médio (R$)"
              placeholder="0,00"
              value={avgPrice}
              onChange={(e) => setAvgPrice(e.target.value)}
            />
            <Input
              label="Data da aplicação"
              type="date"
              value={appDate}
              onChange={(e) => setAppDate(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Valor total investido (R$)"
              placeholder="1.000,00"
              value={invested}
              onChange={(e) => setInvested(e.target.value)}
            />
            <Input
              label="Valor atual informado (R$)"
              placeholder="1.050,00"
              value={currentVal}
              onChange={(e) => setCurrentVal(e.target.value)}
              hint="Atualizado manualmente por você"
            />
          </div>

          <Input
            label="Observações (opcional)"
            placeholder="Corretora, vencimento, estratégia..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />

          {formError && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAssetModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit">{editingAsset ? 'Salvar atualização' : 'Cadastrar ativo'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Aporte / Retirada / Dividendo */}
      <Modal
        open={Boolean(movAsset)}
        onClose={() => setMovAsset(null)}
        title={`Movimentar ${movAsset?.name || ''}`}
      >
        <form onSubmit={handleConfirmMov} className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                ['aporte', 'Aporte'],
                ['retirada', 'Retirada'],
                ['dividendo', 'Dividendo'],
              ] as const
            ).map(([t, label]) => (
              <button
                key={t}
                type="button"
                onClick={() => setMovType(t)}
                className={`cursor-pointer rounded-lg py-2 text-xs font-semibold ${
                  movType === t
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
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
          </div>

          {movType !== 'dividendo' && (
            <Input
              label="Quantidade de cotas/ações (opcional)"
              placeholder="Ex: 5"
              value={movQty}
              onChange={(e) => setMovQty(e.target.value)}
            />
          )}

          <Input
            label="Observação (opcional)"
            placeholder="Detalhes do movimento"
            value={movNote}
            onChange={(e) => setMovNote(e.target.value)}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMovAsset(null)}>
              Cancelar
            </Button>
            <Button type="submit">Confirmar movimentação</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
