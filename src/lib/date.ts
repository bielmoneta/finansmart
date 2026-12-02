/**
 * Utilitários de datas no padrão brasileiro (DD/MM/AAAA) sem desvios de fuso horário.
 */

export const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const MONTHS_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7); // YYYY-MM
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseDateBRToISO(brDate: string): string | null {
  const trimmed = brDate.trim();
  // Already ISO
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, d, m, y] = match;
  const day = Number(d);
  const month = Number(m);
  const year = Number(y);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${m}-${d}`;
}

export function formatMonthLabel(monthKey: string, short = false): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const name = short ? MONTHS_SHORT_PT[m - 1] : MONTHS_PT[m - 1];
  return `${name}/${short ? String(y).slice(2) : y}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, m - 1 + deltaMonths, 1);
  const ny = date.getFullYear();
  const nm = String(date.getMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function getLastNMonths(endMonthKey: string, count: number): string[] {
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    result.push(shiftMonthKey(endMonthKey, -i));
  }
  return result;
}

export function monthsBetween(startISO: string, endISO: string): number {
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  if (!sy || !ey) return 0;
  let months = (ey - sy) * 12 + (em - sm);
  if (ed > sd) months += 0.5;
  return Math.max(0, Math.ceil(months));
}

export function addMonthsToISO(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1 + monthsToAdd, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(d || 1, lastDay);
  const ny = target.getFullYear();
  const nm = String(target.getMonth() + 1).padStart(2, '0');
  const nd = String(clampedDay).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function daysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function firstDayOfWeekInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).getDay(); // 0 = Domingo
}

export function clampDayInMonth(monthKey: string, day: number): string {
  const maxDay = daysInMonth(monthKey);
  const safeDay = Math.max(1, Math.min(day, maxDay));
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

/**
 * Determina o mês de referência (YYYY-MM) da primeira fatura de uma compra no cartão,
 * considerando o dia de fechamento configurado (com tratamento para meses curtos).
 *
 * Regra explícita e consistente para compra no dia exato do fechamento:
 * - Compras realizadas ANTES do dia de fechamento (dia < fechamento efetivo do mês) entram na fatura do mês da compra.
 * - Compras realizadas NO DIA do fechamento ou APÓS (dia >= fechamento efetivo do mês) entram na fatura seguinte.
 *   Exemplo (fechamento dia 25): 05/12 -> Dez/2026; 20/12 -> Dez/2026; 25/12 -> Jan/2027; 26/12 -> Jan/2027.
 */
export function resolveFirstInvoiceMonth(purchaseDateISO: string, closingDay: number): string {
  const monthKey = purchaseDateISO.slice(0, 7);
  const purchaseDay = Number(purchaseDateISO.slice(8, 10));
  const maxDay = daysInMonth(monthKey);
  const effectiveClosingDay = Math.max(1, Math.min(Math.floor(closingDay), maxDay));
  if (purchaseDay >= effectiveClosingDay) {
    return shiftMonthKey(monthKey, 1);
  }
  return monthKey;
}

/**
 * Calcula as datas exatas de fechamento e vencimento para uma fatura dado seu mês de referência (YYYY-MM),
 * separando mês de referência da fatura e mês de pagamento/vencimento.
 *
 * Regra de vencimento:
 * - Se `dueDay <= closingDay` (ex.: fecha dia 25, vence dia 10), o vencimento ocorre no mês SEGUINTE
 *   ao mês de referência (ex.: Fatura Dezembro/2026 fecha em 25/12/2026 e vence em 10/01/2027).
 * - Se `dueDay > closingDay` (ex.: fecha dia 05, vence dia 15), o vencimento ocorre no MESMO mês
 *   de referência (ex.: Fatura Dezembro/2026 fecha em 05/12/2026 e vence em 15/12/2026).
 * - Meses curtos (ex.: dia 31 em fevereiro) são ajustados automaticamente para o último dia válido do mês.
 */
export function computeInvoiceCycleDates(
  referenceMonth: string,
  closingDay: number,
  dueDay: number
): { closingDate: string; dueDate: string; dueMonth: string } {
  const safeClosing = Math.max(1, Math.min(31, Math.floor(closingDay)));
  const safeDue = Math.max(1, Math.min(31, Math.floor(dueDay)));
  const closingDate = clampDayInMonth(referenceMonth, safeClosing);
  const dueMonth = safeDue <= safeClosing ? shiftMonthKey(referenceMonth, 1) : referenceMonth;
  const dueDate = clampDayInMonth(dueMonth, safeDue);
  return { closingDate, dueDate, dueMonth };
}

/**
 * Retorna a diferença em dias corridos entre duas datas ISO (`toISO - fromISO`).
 */
export function daysBetweenISO(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = toISO.slice(0, 10).split('-').map(Number);
  if (!fy || !ty) return 0;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}
