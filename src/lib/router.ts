import { NavigationModule } from '@/types/finance';

export const MODULE_TO_PATH: Record<NavigationModule, string> = {
  dashboard: '/dashboard',
  transactions: '/receitas-e-despesas',
  budgets: '/orcamentos',
  savings: '/economize-mais',
  goals: '/metas',
  emergency: '/reserva',
  investments: '/investimentos',
  cards: '/cartoes',
  simulators: '/simuladores',
  calendar: '/calendario',
  reports: '/relatorios',
  assistant: '/assistente',
  settings: '/configuracoes',
};

const PATH_TO_MODULE: Record<string, NavigationModule> = {
  '/dashboard': 'dashboard',
  '/app': 'dashboard',
  '/receitas-e-despesas': 'transactions',
  '/movimentacoes': 'transactions',
  '/orcamentos': 'budgets',
  '/economize-mais': 'savings',
  '/metas': 'goals',
  '/reserva': 'emergency',
  '/investimentos': 'investments',
  '/cartoes': 'cards',
  '/simuladores': 'simulators',
  '/calendario': 'calendar',
  '/relatorios': 'reports',
  '/assistente': 'assistant',
  '/configuracoes': 'settings',
};

export type PublicRoute =
  | '/'
  | '/sobre'
  | '/landing'
  | '/login'
  | '/cadastro'
  | '/recuperar-senha'
  | '/privacidade'
  | '/termos';

export function normalizePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return clean.toLowerCase();
}

export function getModuleFromPath(pathname: string): NavigationModule | null {
  return PATH_TO_MODULE[normalizePath(pathname)] || null;
}

export function isPrivatePath(pathname: string): boolean {
  return getModuleFromPath(pathname) !== null;
}

export function isPublicAuthPath(pathname: string): boolean {
  const norm = normalizePath(pathname);
  return norm === '/login' || norm === '/cadastro' || norm === '/recuperar-senha';
}

export function isLandingPath(pathname: string): boolean {
  const norm = normalizePath(pathname);
  return norm === '/' || norm === '/sobre' || norm === '/landing';
}

export function isLegalPath(pathname: string): 'privacidade' | 'termos' | null {
  const norm = normalizePath(pathname);
  if (norm === '/privacidade') return 'privacidade';
  if (norm === '/termos') return 'termos';
  return null;
}
