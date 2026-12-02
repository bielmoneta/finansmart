/**
 * Motor de precisão decimal para cálculos financeiros (FinanSmart).
 * Todas as quantias monetárias são manipuladas em centavos inteiros (number seguro até 9e15 centavos = R$ 90 trilhões),
 * eliminando completamente erros de ponto flutuante IEEE-754 (ex: 0.1 + 0.2 !== 0.3).
 */

export function toCents(value: number | string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0;
    return Math.round(value * 100);
  }
  return parseBRLToCents(value);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export function parseBRLToCents(raw: string): number {
  if (!raw) return 0;
  const trimmed = raw.trim().replace(/R\$\s?/gi, '').replace(/\s+/g, '');
  if (!trimmed) return 0;

  const isNegative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/^[+-]/, '');

  // Support both Brazilian format (1.234,56) and US/numeric format (1234.56)
  let normalized = unsigned;
  if (unsigned.includes(',') && unsigned.includes('.')) {
    // Whichever separator appears last is the decimal separator
    if (unsigned.lastIndexOf(',') > unsigned.lastIndexOf('.')) {
      normalized = unsigned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = unsigned.replace(/,/g, '');
    }
  } else if (unsigned.includes(',')) {
    normalized = unsigned.replace(',', '.');
  }

  // Exact string-based decimal parsing to avoid binary floating rounding issues
  const clean = normalized.replace(/[^0-9.]/g, '');
  if (!clean) return 0;

  const parts = clean.split('.');
  const integerPart = parseInt(parts[0] || '0', 10) || 0;
  const decimalRaw = (parts[1] || '').padEnd(3, '0');
  const firstTwo = parseInt(decimalRaw.slice(0, 2), 10) || 0;
  const thirdDigit = parseInt(decimalRaw.slice(2, 3), 10) || 0;
  const roundedDecimals = firstTwo + (thirdDigit >= 5 ? 1 : 0);

  const totalCents = integerPart * 100 + roundedDecimals;
  return isNegative ? -totalCents : totalCents;
}

export function formatBRL(cents: number, options?: { showSign?: boolean; compact?: boolean }): string {
  const safeCents = Math.round(Number.isFinite(cents) ? cents : 0);
  const value = safeCents / 100;

  if (options?.compact && Math.abs(value) >= 1000) {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : options?.showSign && value > 0 ? '+' : '';
    if (abs >= 1_000_000) {
      return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')} mi`;
    }
    return `${sign}R$ ${(abs / 1_000).toFixed(1).replace('.', ',')} mil`;
  }

  const formatted = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (safeCents < 0) return `-${formatted}`;
  if (options?.showSign && safeCents > 0) return `+${formatted}`;
  return formatted;
}

export function formatCentsForInput(cents: number): string {
  const safe = Math.round(Number.isFinite(cents) ? cents : 0);
  return (safe / 100).toFixed(2).replace('.', ',');
}

export function sumCents(values: number[]): number {
  let acc = 0;
  for (const v of values) {
    acc += Math.round(Number.isFinite(v) ? v : 0);
  }
  return acc;
}

export function percentage(partCents: number, totalCents: number): number {
  if (!totalCents || totalCents === 0) return 0;
  return Math.round((partCents / totalCents) * 1000) / 10; // 1 decimal place
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0%';
  return `${value.toFixed(decimals).replace('.', ',')}%`;
}

/**
 * Divide um valor total em centavos em N parcelas exatas sem perder ou inventar centavos.
 * Diferenças de arredondamento (resto em centavos) são ajustadas consistentemente na última parcela,
 * garantindo que a soma das parcelas seja sempre exatamente igual ao valor total.
 */
export function splitInstallmentsCents(totalCents: number, installments: number): number[] {
  const safeTotal = Math.max(0, Math.round(totalCents));
  const count = Math.max(1, Math.floor(installments));
  const base = Math.floor(safeTotal / count);
  const remainder = safeTotal - base * count;

  return Array.from({ length: count }, (_, idx) => (idx === count - 1 ? base + remainder : base));
}

export interface CompoundInterestPoint {
  month: number;
  label: string;
  investedCents: number;
  interestCents: number;
  totalCents: number;
}

export interface CompoundInterestResult {
  totalInvestedCents: number;
  totalInterestCents: number;
  finalAmountCents: number;
  schedule: CompoundInterestPoint[];
}

export type CapitalizationFrequency = 'mensal' | 'trimestral' | 'semestral' | 'anual';

/**
 * Simulação de juros compostos com arredondamento em centavos a cada período de capitalização.
 */
export function calculateCompoundInterest(params: {
  initialCents: number;
  monthlyContributionCents: number;
  annualRatePercent: number;
  months: number;
  frequency: CapitalizationFrequency;
}): CompoundInterestResult {
  const { initialCents, monthlyContributionCents, annualRatePercent, months, frequency } = params;
  const safeMonths = Math.max(1, Math.min(600, Math.floor(months)));
  const annualRate = Math.max(0, annualRatePercent) / 100;

  const periodMonths =
    frequency === 'mensal'
      ? 1
      : frequency === 'trimestral'
      ? 3
      : frequency === 'semestral'
      ? 6
      : 12;

  // Equivalent period rate: (1 + annualRate)^(periodMonths/12) - 1
  const periodRate = Math.pow(1 + annualRate, periodMonths / 12) - 1;

  let balance = Math.max(0, Math.round(initialCents));
  let invested = balance;
  const schedule: CompoundInterestPoint[] = [
    {
      month: 0,
      label: 'Início',
      investedCents: invested,
      interestCents: 0,
      totalCents: balance,
    },
  ];

  for (let m = 1; m <= safeMonths; m++) {
    balance += Math.max(0, Math.round(monthlyContributionCents));
    invested += Math.max(0, Math.round(monthlyContributionCents));

    if (m % periodMonths === 0) {
      const interestEarned = Math.round(balance * periodRate);
      balance += interestEarned;
    }

    schedule.push({
      month: m,
      label: m % 12 === 0 ? `${m / 12}a` : `${m}m`,
      investedCents: invested,
      interestCents: Math.max(0, balance - invested),
      totalCents: balance,
    });
  }

  return {
    totalInvestedCents: invested,
    totalInterestCents: Math.max(0, balance - invested),
    finalAmountCents: balance,
    schedule,
  };
}
