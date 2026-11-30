import { UserFinancialData } from '@/types/finance';
import {
  getAvailableBalanceCents,
  getCardInvoiceSummary,
  getCardUsedLimitCents,
  getMonthMetrics,
  getNetWorthCents,
  getTotalInvestmentsCurrentCents,
} from './analytics';
import { formatDateBR, formatMonthLabel, monthsBetween, shiftMonthKey, todayISO } from './date';
import { formatBRL, formatPercent, parseBRLToCents, percentage, sumCents } from './money';
import { analyzeSavingsOpportunities } from './savingsEngine';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  highlights?: { label: string; value: string; tone?: 'positive' | 'negative' | 'info' }[];
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractAmountCentsFromQuestion(question: string): number | null {
  const match = question.match(/r\$\s*([\d.,]+)|(\d{2,}(?:[.,]\d{2})?)/i);
  if (!match) return null;
  const candidate = match[1] || match[2];
  const cents = parseBRLToCents(candidate);
  return cents > 0 ? cents : null;
}

/**
 * Motor local de consultoria financeira inteligente (100% fundamentado nos dados reais do usuário).
 * Não inventa dados, não promete rentabilidades e considera riscos ao mencionar investimentos.
 */
export function generateAssistantReply(
  question: string,
  data: UserFinancialData,
  activeMonth: string
): Omit<AssistantMessage, 'id' | 'role' | 'timestamp'> {
  const q = normalizeText(question);
  const current = getMonthMetrics(data, activeMonth);
  const prev = getMonthMetrics(data, shiftMonthKey(activeMonth, -1));
  const savings = analyzeSavingsOpportunities(data, activeMonth);
  const budget = data.budgets[activeMonth];
  const available = getAvailableBalanceCents(data);
  const netWorth = getNetWorthCents(data);
  const investedCurrent = getTotalInvestmentsCurrentCents(data);
  const monthLabel = formatMonthLabel(activeMonth);

  // 1. Onde estou gastando mais dinheiro?
  if (
    q.includes('onde estou gastando') ||
    q.includes('maior gasto') ||
    q.includes('maiores gastos') ||
    q.includes('mais dinheiro') ||
    q.includes('categorias')
  ) {
    if (current.byCategory.length === 0) {
      return {
        content: `Ainda não há despesas cadastradas em ${monthLabel}. Registre seus gastos na aba **Receitas e despesas** ou em **Cartões e parcelas** para que eu possa identificar exatamente para onde está indo o seu dinheiro.`,
      };
    }

    const top3 = current.byCategory.slice(0, 3);
    const lines = top3
      .map(
        (c, i) =>
          `${i + 1}. **${c.category}**: ${formatBRL(c.amountCents)} (${formatPercent(c.sharePct)} do total)`
      )
      .join('\n');

    const topItem = [...current.expenseItems].sort((a, b) => b.amountCents - a.amountCents)[0];

    return {
      content:
        `Em **${monthLabel}**, suas despesas somam **${formatBRL(current.expenseCents)}**. As categorias que mais consumiram sua renda foram:\n\n` +
        `${lines}\n\n` +
        (topItem
          ? `O maior lançamento individual foi **"${topItem.description}"** (${formatBRL(topItem.amountCents)} em ${topItem.category}).\n\n`
          : '') +
        `Dica prática: começar otimizando **${top3[0].category}** traz o maior impacto imediato no seu orçamento.`,
      highlights: top3.map((c) => ({
        label: c.category,
        value: `${formatBRL(c.amountCents)} (${formatPercent(c.sharePct)})`,
        tone: 'negative',
      })),
    };
  }

  // 2. Como posso economizar R$ X por mês?
  if (q.includes('economizar') || q.includes('reduzir gastos') || q.includes('cortar')) {
    const targetCents = extractAmountCentsFromQuestion(question) || 20000; // default R$ 200
    if (current.expenseCents === 0) {
      return {
        content: `Para montar um plano realista de como economizar **${formatBRL(targetCents)}/mês**, preciso primeiro das suas despesas cadastradas em ${monthLabel}. Assim que registrar seus gastos, consigo apontar exatamente quais categorias podem gerar essa economia.`,
      };
    }

    const activeOps = savings.opportunities.filter((o) => o.status !== 'nao_aplicavel');
    let accumulated = 0;
    const chosen: string[] = [];

    for (const op of activeOps) {
      if (op.kind === 'variable_reduction' && chosen.length > 0) continue;
      accumulated += op.monthlyPotentialCents;
      chosen.push(
        `- **${op.title}**: potencial de **${formatBRL(op.monthlyPotentialCents)}/mês** — ${op.actionSuggestion}`
      );
      if (accumulated >= targetCents && chosen.length >= 2) break;
    }

    const gap = Math.max(0, targetCents - accumulated);
    const variableCutPct =
      current.variableExpenseCents > 0
        ? percentage(targetCents, current.variableExpenseCents)
        : 0;

    return {
      content:
        `Com base nos seus dados reais de **${monthLabel}**, veja um plano objetivo para economizar **${formatBRL(targetCents)} por mês** (${formatBRL(targetCents * 12)} em 1 ano):\n\n` +
        (chosen.length > 0
          ? `${chosen.join('\n')}\n\n`
          : `Seus gastos variáveis atuais são de **${formatBRL(current.variableExpenseCents)}**. Reduzir cerca de **${formatPercent(Math.min(100, variableCutPct))}** neles atinge a meta de ${formatBRL(targetCents)}.\n\n`) +
        (gap > 0
          ? `Essas ações cobrem **${formatBRL(accumulated)}/mês**. Para completar os **${formatBRL(gap)}** restantes, revise pequenos gastos diários variáveis (${formatBRL(Math.ceil(gap / 30))}/dia).`
          : `Somente com essas ações identificadas nos seus registros, o potencial estimado chega a **${formatBRL(accumulated)}/mês**, superando sua meta de ${formatBRL(targetCents)}!`),
      highlights: [
        { label: 'Meta mensal', value: formatBRL(targetCents), tone: 'info' },
        { label: 'Potencial identificado', value: formatBRL(accumulated), tone: 'positive' },
        { label: 'Impacto em 12 meses', value: formatBRL(targetCents * 12), tone: 'positive' },
      ],
    };
  }

  // 3. Quanto posso gastar com [categoria] neste mês? (ex: lazer, alimentação, compras...)
  if (
    q.includes('quanto posso gastar') ||
    q.includes('posso gastar') ||
    q.includes('limite de') ||
    q.includes('orcamento de')
  ) {
    const allCats = Array.from(
      new Set([
        ...Object.keys(budget?.categoryLimits || {}),
        ...current.byCategory.map((c) => c.category),
        'Lazer',
        'Alimentação',
        'Transporte',
        'Compras pessoais',
        'Assinaturas',
        'Saúde',
        'Moradia',
      ])
    );

    const matchedCat = allCats.find((c) => q.includes(normalizeText(c)));

    if (matchedCat) {
      const spent = current.byCategory.find((c) => c.category === matchedCat)?.amountCents || 0;
      const limit = budget?.categoryLimits[matchedCat] || 0;

      if (limit > 0) {
        const remaining = limit - spent;
        const pct = percentage(spent, limit);
        return {
          content:
            remaining >= 0
              ? `No seu orçamento de **${monthLabel}** para **${matchedCat}**, você definiu um teto de **${formatBRL(limit)}** e já utilizou **${formatBRL(spent)}** (${formatPercent(pct)}).\n\nVocê ainda pode gastar até **${formatBRL(remaining)}** nesta categoria sem estourar o planejamento.`
              : `Atenção: em **${matchedCat}**, o orçamento definido para ${monthLabel} era **${formatBRL(limit)}**, mas você já registrou **${formatBRL(spent)}** (${formatPercent(pct)}). O limite foi ultrapassado em **${formatBRL(Math.abs(remaining))}** — o ideal é pausar novos gastos nessa categoria este mês.`,
          highlights: [
            { label: `Orçamento ${matchedCat}`, value: formatBRL(limit), tone: 'info' },
            { label: 'Já utilizado', value: formatBRL(spent), tone: remaining < 0 ? 'negative' : 'info' },
            {
              label: remaining >= 0 ? 'Disponível' : 'Excedido',
              value: formatBRL(Math.abs(remaining)),
              tone: remaining >= 0 ? 'positive' : 'negative',
            },
          ],
        };
      }

      const incomeBase = current.incomeCents || data.profile.monthlyIncomeCents;
      const suggestedShare = matchedCat === 'Lazer' ? 0.1 : matchedCat === 'Alimentação' ? 0.2 : 0.1;
      const suggestedCap = Math.round(incomeBase * suggestedShare);
      return {
        content:
          `Você ainda não definiu um limite específico para **${matchedCat}** no módulo de **Orçamentos** em ${monthLabel}. Até agora, você gastou **${formatBRL(spent)}** nessa categoria.\n\n` +
          (incomeBase > 0
            ? `Considerando sua renda base de **${formatBRL(incomeBase)}**, uma referência saudável seria limitar ${matchedCat} a cerca de **${formatBRL(suggestedCap)}/mês** (restando ${formatBRL(Math.max(0, suggestedCap - spent))} se adotar essa referência). Cadastre seu teto na aba **Orçamentos** para receber alertas automáticos em 70% e 90%.`
            : `Cadastre sua renda e defina limites na aba **Orçamentos** para que eu acompanhe exatamente quanto ainda pode gastar.`),
      };
    }

    // Orçamento geral
    if (budget && budget.overallLimitCents > 0) {
      const rem = budget.overallLimitCents - current.expenseCents;
      return {
        content:
          rem >= 0
            ? `No orçamento geral de **${monthLabel}** (${formatBRL(budget.overallLimitCents)}), você já gastou **${formatBRL(current.expenseCents)}** e ainda tem **${formatBRL(rem)}** disponíveis.`
            : `Seu orçamento geral de **${formatBRL(budget.overallLimitCents)}** foi ultrapassado em **${formatBRL(Math.abs(rem))}**.`,
      };
    }
  }

  // 4. Metas financeiras (ex: comprar um computador, celular, viagem, carro, imóvel)
  if (
    q.includes('meta') ||
    q.includes('comprar') ||
    q.includes('computador') ||
    q.includes('celular') ||
    q.includes('viagem') ||
    q.includes('carro') ||
    q.includes('imovel') ||
    q.includes('guardar para')
  ) {
    const matchedGoal = data.goals.find(
      (g) =>
        q.includes(normalizeText(g.name)) ||
        normalizeText(g.name)
          .split(' ')
          .some((word) => word.length > 4 && q.includes(word))
    );

    if (matchedGoal) {
      const remaining = Math.max(0, matchedGoal.targetCents - matchedGoal.currentCents);
      const monthsLeft = Math.max(1, monthsBetween(todayISO(), matchedGoal.deadlineDate));
      const monthlyNeeded = Math.ceil(remaining / monthsLeft);
      const pct = percentage(matchedGoal.currentCents, matchedGoal.targetCents);

      return {
        content:
          `Encontrei sua meta **"${matchedGoal.name}"**!\n\n` +
          `- Valor desejado: **${formatBRL(matchedGoal.targetCents)}**\n` +
          `- Já acumulado: **${formatBRL(matchedGoal.currentCents)}** (${formatPercent(pct)})\n` +
          `- Falta acumular: **${formatBRL(remaining)}**\n` +
          `- Prazo: **${formatDateBR(matchedGoal.deadlineDate)}** (${monthsLeft} ${monthsLeft === 1 ? 'mês' : 'meses'} restantes)\n\n` +
          `Para alcançar esse objetivo no prazo, você precisa guardar **${formatBRL(monthlyNeeded)} por mês**.` +
          (current.savedCents > 0
            ? ` Hoje sua economia mensal está em **${formatBRL(current.savedCents)}**, ${current.savedCents >= monthlyNeeded ? 'o que já comporta esse aporte!' : `faltando ${formatBRL(monthlyNeeded - current.savedCents)}/mês — veja oportunidades na aba Economize Mais.`}`
            : ''),
        highlights: [
          { label: 'Falta acumular', value: formatBRL(remaining), tone: 'info' },
          { label: 'Guardar por mês', value: formatBRL(monthlyNeeded), tone: 'positive' },
          { label: 'Prazo', value: formatDateBR(matchedGoal.deadlineDate), tone: 'info' },
        ],
      };
    }

    const askedAmount = extractAmountCentsFromQuestion(question);
    if (askedAmount) {
      const in6 = Math.ceil(askedAmount / 6);
      const in12 = Math.ceil(askedAmount / 12);
      const in18 = Math.ceil(askedAmount / 18);
      return {
        content:
          `Para juntar **${formatBRL(askedAmount)}** sem depender de dívidas, veja os aportes mensais necessários:\n\n` +
          `- Em **6 meses**: ${formatBRL(in6)}/mês\n` +
          `- Em **12 meses**: ${formatBRL(in12)}/mês\n` +
          `- Em **18 meses**: ${formatBRL(in18)}/mês\n\n` +
          `Você pode cadastrar esse objetivo na aba **Metas financeiras** e acompanhar sua evolução automaticamente.`,
      };
    }

    if (data.goals.length > 0) {
      const list = data.goals
        .map((g) => {
          const rem = Math.max(0, g.targetCents - g.currentCents);
          const m = Math.max(1, monthsBetween(todayISO(), g.deadlineDate));
          return `- **${g.name}**: falta ${formatBRL(rem)} → **${formatBRL(Math.ceil(rem / m))}/mês** até ${formatDateBR(g.deadlineDate)}`;
        })
        .join('\n');
      return {
        content: `Você ainda não cadastrou uma meta específica com esse nome, mas aqui estão suas metas atuais e quanto precisa guardar por mês:\n\n${list}\n\nSe desejar planejar um computador ou outro bem específico, cadastre em **Metas financeiras** com o valor desejado e prazo.`,
      };
    }

    return {
      content: `Você ainda não cadastrou metas financeiras. Informe o valor aproximado na pergunta (ex: *"Quanto preciso guardar para comprar um computador de R$ 4.500?"*) ou crie uma meta na aba **Metas financeiras** para calcularmos o aporte mensal ideal.`,
    };
  }

  // 5. Estou gastando mais do que deveria?
  if (
    q.includes('mais do que deveria') ||
    q.includes('gastando muito') ||
    q.includes('gastando demais') ||
    q.includes('saude financeira') ||
    q.includes('como esta minha situacao')
  ) {
    const incomeBase = current.incomeCents || data.profile.monthlyIncomeCents;
    if (incomeBase === 0 && current.expenseCents === 0) {
      return {
        content: `Ainda não há receitas nem despesas registradas em ${monthLabel} para avaliar seu nível de gastos. Preencha seus dados na aba **Receitas e despesas** ou complete seu perfil em **Configurações**.`,
      };
    }

    const committed = percentage(current.expenseCents, incomeBase);
    const momDiff = prev.expenseCents > 0 ? current.expenseCents - prev.expenseCents : 0;
    const momPct = prev.expenseCents > 0 ? percentage(momDiff, prev.expenseCents) : 0;

    let diagnosis = '';
    if (committed > 100) {
      diagnosis = `**Sim — alerta vermelho.** Suas despesas (${formatBRL(current.expenseCents)}) já ultrapassaram sua renda (${formatBRL(incomeBase)}), comprometendo **${formatPercent(committed)}**.`;
    } else if (committed >= 85) {
      diagnosis = `**Atenção elevada.** Você comprometeu **${formatPercent(committed)}** da sua renda em ${monthLabel}, restando pouca margem para imprevistos e metas.`;
    } else if (committed >= 70) {
      diagnosis = `**Sinal de atenção.** Você está comprometendo **${formatPercent(committed)}** da renda — dentro do limite, mas próximo do teto recomendado de 70%–80% para manter boa taxa de poupança.`;
    } else {
      diagnosis = `**Você está em um ritmo saudável!** Comprometeu **${formatPercent(committed)}** da sua renda em ${monthLabel}, conseguindo poupar **${formatBRL(Math.max(0, incomeBase - current.expenseCents))}**.`;
    }

    return {
      content:
        `${diagnosis}\n\n` +
        (prev.expenseCents > 0
          ? `Comparado a ${formatMonthLabel(prev.month)}, seus gastos variaram **${momDiff >= 0 ? '+' : ''}${formatPercent(momPct)}** (${momDiff >= 0 ? '+' : '-'}${formatBRL(Math.abs(momDiff))}).\n\n`
          : '') +
        (current.byCategory[0]
          ? `O principal foco de atenção é **${current.byCategory[0].category}** (${formatBRL(current.byCategory[0].amountCents)}).`
          : ''),
      highlights: [
        { label: 'Renda comprometida', value: formatPercent(committed), tone: committed > 80 ? 'negative' : 'positive' },
        { label: 'Despesas do mês', value: formatBRL(current.expenseCents), tone: 'negative' },
        { label: 'Economia no mês', value: formatBRL(current.savedCents), tone: current.savedCents >= 0 ? 'positive' : 'negative' },
      ],
    };
  }

  // 6. Reserva de emergência
  if (q.includes('reserva') || q.includes('emergencia')) {
    const er = data.emergencyReserve;
    const recommended = er.monthlyEssentialExpensesCents * er.coverageMonths;
    const missing = Math.max(0, recommended - er.currentReserveCents);
    const pct = percentage(er.currentReserveCents, recommended);

    return {
      content:
        `Sua **Reserva de Emergência** está configurada para cobrir **${er.coverageMonths} meses** de despesas essenciais (${formatBRL(er.monthlyEssentialExpensesCents)}/mês):\n\n` +
        `- Valor recomendado: **${formatBRL(recommended)}**\n` +
        `- Valor acumulado: **${formatBRL(er.currentReserveCents)}** (${formatPercent(pct)})\n` +
        `- Quanto falta: **${formatBRL(missing)}**\n\n` +
        `Lembrete importante: mantenha a reserva exclusivamente em aplicações de **liquidez imediata e baixíssimo risco** (como Tesouro Selic ou CDB de liquidez diária de instituição sólida) — ativos voláteis como ações, FIIs ou criptomoedas não entram nesse cálculo.`,
      highlights: [
        { label: 'Recomendado', value: formatBRL(recommended), tone: 'info' },
        { label: 'Acumulado', value: formatBRL(er.currentReserveCents), tone: 'positive' },
        { label: 'Falta', value: formatBRL(missing), tone: missing > 0 ? 'negative' : 'positive' },
      ],
    };
  }

  // 7. Cartões e faturas
  if (q.includes('cartao') || q.includes('fatura') || q.includes('parcela')) {
    if (data.creditCards.length === 0) {
      return {
        content: `Você ainda não cadastrou cartões de crédito. Acesse **Cartões e parcelas** para controlar limites, fechamentos e faturas futuras sem duplicidade.`,
      };
    }

    const lines = data.creditCards.map((c) => {
      const inv = getCardInvoiceSummary(data, c, activeMonth);
      const used = getCardUsedLimitCents(data, c.id);
      return `- **${c.name}**: fatura de ${monthLabel} em **${formatBRL(inv.totalCents)}** (${inv.status}), limite utilizado total de **${formatBRL(used)}** de ${formatBRL(c.limitCents)}.`;
    });

    const totalInvoices = sumCents(
      data.creditCards.map((c) => getCardInvoiceSummary(data, c, activeMonth).totalCents)
    );

    return {
      content: `Resumo dos seus cartões de crédito em **${monthLabel}**:\n\n${lines.join('\n')}\n\nTotal de faturas no mês: **${formatBRL(totalInvoices)}**.`,
      highlights: [
        { label: `Faturas (${monthLabel})`, value: formatBRL(totalInvoices), tone: 'negative' },
      ],
    };
  }

  // 8. Investimentos (com aviso claro de risco, sem prometer retorno)
  if (q.includes('investir') || q.includes('investimento') || q.includes('carteira') || q.includes('patrimonio')) {
    const invested = sumCents(data.investments.map((i) => i.investedCents));
    const gain = investedCurrent - invested;
    const gainPct = invested > 0 ? percentage(gain, invested) : 0;

    return {
      content:
        `Sua situação patrimonial atual com base nos valores informados:\n\n` +
        `- Patrimônio total estimado: **${formatBRL(netWorth)}**\n` +
        `- Saldo disponível: **${formatBRL(available)}**\n` +
        `- Reserva de emergência: **${formatBRL(data.emergencyReserve.currentReserveCents)}**\n` +
        `- Carteira de investimentos (valores manuais): **${formatBRL(investedCurrent)}** (${invested > 0 ? `variação de ${gain >= 0 ? '+' : ''}${formatPercent(gainPct)} sobre ${formatBRL(invested)} aportados` : 'nenhum ativo cadastrado ainda'}).\n\n` +
        `**Nota de responsabilidade e risco:** antes de investir em ativos de renda variável (ações, FIIs, ETFs ou criptomoedas), certifique-se de que sua reserva de emergência está formada. Toda aplicação possui riscos compatíveis com o seu perfil e horizonte de prazo — não existem garantias de rentabilidade futura.`,
      highlights: [
        { label: 'Patrimônio Total', value: formatBRL(netWorth), tone: 'info' },
        { label: 'Carteira Atual', value: formatBRL(investedCurrent), tone: 'positive' },
      ],
    };
  }

  // 9. Como posso melhorar minha situação financeira? (visão holística personalizada)
  const steps: string[] = [];
  const er = data.emergencyReserve;
  const erTarget = er.monthlyEssentialExpensesCents * er.coverageMonths;

  if (current.expenseCents === 0 && current.incomeCents === 0) {
    steps.push('1. **Registre suas movimentações reais** em *Receitas e despesas* para termos um diagnóstico preciso.');
  } else {
    if (current.savedCents <= 0) {
      steps.push(
        `1. **Estancar o déficit mensal (${formatBRL(Math.abs(current.savedCents))})**: priorize reduzir gastos variáveis (${formatBRL(current.variableExpenseCents)}) e revisar assinaturas (${formatBRL(savings.subscriptionsTotalCents)}).`
      );
    } else {
      steps.push(
        `1. **Manter e ampliar sua taxa de poupança**: você está economizando **${formatBRL(current.savedCents)}** em ${monthLabel}. Direcione esse valor logo ao receber sua renda ("pague-se primeiro").`
      );
    }
  }

  if (erTarget > 0 && er.currentReserveCents < erTarget) {
    steps.push(
      `2. **Completar a Reserva de Emergência**: você já acumulou ${formatPercent(percentage(er.currentReserveCents, erTarget))} da meta de ${formatBRL(erTarget)} (faltam ${formatBRL(erTarget - er.currentReserveCents)}).`
    );
  } else if (erTarget === 0) {
    steps.push(
      `2. **Configurar sua Reserva de Emergência**: defina suas despesas essenciais mensais na aba *Reserva de emergência* para planejar de 3 a 12 meses de proteção.`
    );
  }

  if (!budget || budget.overallLimitCents === 0) {
    steps.push(
      `3. **Definir tetos no módulo de Orçamentos**: criar limites por categoria reduz gastos por impulso e ativa alertas em 70% e 90%.`
    );
  }

  if (savings.totalMonthlyPotentialCents > 0) {
    steps.push(
      `4. **Ativar as ações do Economize Mais**: identifiquei até **${formatBRL(savings.totalMonthlyPotentialCents)}/mês** em oportunidades reais de economia (${formatBRL(savings.total12mPotentialCents)} em 12 meses).`
    );
  }

  if (data.goals.length === 0) {
    steps.push(
      `5. **Criar metas com prazo claro**: dar um propósito concreto ao dinheiro economizado aumenta muito a disciplina mensal.`
    );
  }

  return {
    content:
      `Analisei todo o seu painel financeiro de **${monthLabel}**. Aqui está o plano de prioridades mais eficaz para melhorar sua situação financeira agora:\n\n` +
      `${steps.join('\n')}\n\n` +
      `Se quiser aprofundar em algum ponto, pergunte sobre uma categoria específica, suas metas, cartões ou quanto precisa economizar por mês!`,
    highlights: [
      { label: 'Saldo Disponível', value: formatBRL(available), tone: available >= 0 ? 'positive' : 'negative' },
      { label: 'Patrimônio Total', value: formatBRL(netWorth), tone: 'info' },
      { label: 'Economia Potencial/mês', value: formatBRL(savings.totalMonthlyPotentialCents), tone: 'positive' },
    ],
  };
}
