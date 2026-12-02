import { AuthUser, UserFinancialData } from '@/types/finance';
import { createEmptyUserData } from './userFactory';
import { logSecurityEvent } from '@/lib/securityLog';

const USERS_INDEX_KEY = 'finansmart_v1_users';
const SESSION_KEY = 'finansmart_v1_session';
const DATA_PREFIX = 'finansmart_v1_data_';
const PUBLIC_THEME_KEY = 'finansmart_v1_public_theme';
const LEGACY_DEMO_USER_ID = 'demo-sandbox-user';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_BACKUP_JSON_BYTES = 5 * 1024 * 1024; // 5 MB
const PBKDF2_ITERATIONS = 210_000;
const PBKDF2_PREFIX = 'pbkdf2v1:';
const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

export function validatePasswordPolicy(
  password: string
): { ok: true } | { ok: false; error: string } {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `A senha não pode ultrapassar ${MAX_PASSWORD_LENGTH} caracteres.`,
    };
  }
  return { ok: true };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function legacySha256Hash(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
}

/**
 * Deriva hash forte via PBKDF2-SHA256 (210.000 iterações) com Web Crypto API
 * para o modo de armazenamento local (usado apenas quando Supabase não está configurado).
 */
export async function hashPassword(password: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(`finansmart:v1:${salt}`),
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const hex = Array.from(new Uint8Array(derived))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${PBKDF2_PREFIX}${hex}`;
  }
  return legacySha256Hash(password, salt);
}

export async function verifyPassword(
  password: string,
  salt: string,
  storedHash: string
): Promise<boolean> {
  if (storedHash.startsWith(PBKDF2_PREFIX)) {
    const derived = await hashPassword(password, salt);
    return timingSafeEqualStr(derived, storedHash);
  }
  const legacy = await legacySha256Hash(password, salt);
  return timingSafeEqualStr(legacy, storedHash);
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Remove exclusivamente resíduos legados de dados demonstrativos,
 * preservando integralmente contas reais existentes e seus lançamentos.
 */
export function purgeLegacyDemoStorage() {
  try {
    localStorage.removeItem(`${DATA_PREFIX}${LEGACY_DEMO_USER_ID}`);
    const rawSession = localStorage.getItem(SESSION_KEY);
    if (rawSession) {
      const parsed = JSON.parse(rawSession) as { id?: string; isDemo?: boolean };
      if (parsed?.id === LEGACY_DEMO_USER_ID || parsed?.isDemo) {
        localStorage.removeItem(SESSION_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getPublicTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(PUBLIC_THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function savePublicTheme(theme: 'light' | 'dark') {
  try {
    localStorage.setItem(PUBLIC_THEME_KEY, theme);
  } catch {
    // ignore
  }
}

function readUsersIndex(): StoredUserRecord[] {
  try {
    const raw = localStorage.getItem(USERS_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUsersIndex(users: StoredUserRecord[]) {
  localStorage.setItem(USERS_INDEX_KEY, JSON.stringify(users));
}

export function isSupabaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
}

export function getActiveSession(): AuthUser | null {
  purgeLegacyDemoStorage();
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed?.id || !parsed?.email || parsed.id === LEGACY_DEMO_USER_ID) return null;
    // Verifica se o usuário existe no índice local de contas cadastradas
    const users = readUsersIndex();
    if (!users.some((u) => u.id === parsed.id)) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveSession(user: AuthUser | null) {
  if (!user) {
    localStorage.removeItem(SESSION_KEY);
  } else {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  }
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const name = params.name.trim();

  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: 'Informe seu nome completo (entre 2 e 100 caracteres).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  const pwCheck = validatePasswordPolicy(params.password);
  if (!pwCheck.ok) {
    return { ok: false, error: pwCheck.error };
  }

  const users = readUsersIndex();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Já existe uma conta cadastrada com este e-mail.' };
  }

  const salt = generateId('salt');
  const passwordHash = await hashPassword(params.password, salt);
  const newUser: StoredUserRecord = {
    id: generateId('usr'),
    name,
    email,
    passwordHash,
    salt,
    createdAt: new Date().toISOString(),
  };

  users.push(newUser);
  writeUsersIndex(users);

  // Nova conta começa 100% zerada e isolada para este userId
  const initialData = createEmptyUserData({
    ownerUserId: newUser.id,
    name,
    email,
    theme: getPublicTheme(),
  });
  saveUserData(newUser.id, initialData);

  const authUser: AuthUser = {
    id: newUser.id,
    name: newUser.name,
    email: newUser.email,
    createdAt: newUser.createdAt,
  };
  saveActiveSession(authUser);

  return { ok: true, user: authUser };
}

export async function loginUser(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const users = readUsersIndex();
  const found = users.find((u) => u.email === email);

  if (!found) {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }

  const validPassword = await verifyPassword(params.password, found.salt, found.passwordHash);
  if (!validPassword) {
    logSecurityEvent('auth_login_failed', { mode: 'local' });
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }

  // Migração transparente de hash legado SHA-256 para PBKDF2-SHA256
  if (!found.passwordHash.startsWith(PBKDF2_PREFIX)) {
    found.passwordHash = await hashPassword(params.password, found.salt);
    writeUsersIndex(users);
  }

  const authUser: AuthUser = {
    id: found.id,
    name: found.name,
    email: found.email,
    createdAt: found.createdAt,
  };
  saveActiveSession(authUser);
  return { ok: true, user: authUser };
}

export function logoutUser() {
  saveActiveSession(null);
}

/**
 * Carrega dados financeiros estritamente isolados por userId (equivalente local ao RLS por auth.uid()).
 * Rejeita qualquer registro pertencente a outro usuário.
 */
export function loadUserData(user: AuthUser): UserFinancialData {
  const storageKey = `${DATA_PREFIX}${user.id}`;
  const baseEmpty = createEmptyUserData({
    ownerUserId: user.id,
    name: user.name,
    email: user.email,
    theme: getPublicTheme(),
  });

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as UserFinancialData;
      // Garante isolamento estrito: se houver ownerUserId diferente, nunca carrega dados de outra conta
      if (parsed && parsed.ownerUserId && parsed.ownerUserId !== user.id) {
        saveUserData(user.id, baseEmpty);
        return baseEmpty;
      }
      if (parsed && parsed.profile && Array.isArray(parsed.transactions)) {
        const merged: UserFinancialData = {
          ...baseEmpty,
          ...parsed,
          ownerUserId: user.id,
          profile: {
            ...baseEmpty.profile,
            ...parsed.profile,
            email: user.email,
          },
        };
        if (!parsed.ownerUserId) {
          saveUserData(user.id, merged);
        }
        return merged;
      }
    }
  } catch {
    // fallback para conta zerada
  }

  saveUserData(user.id, baseEmpty);
  return baseEmpty;
}

export function saveUserData(userId: string, data: UserFinancialData) {
  if (!userId || userId === LEGACY_DEMO_USER_ID) return;
  const scoped: UserFinancialData = {
    ...data,
    ownerUserId: userId,
  };
  localStorage.setItem(`${DATA_PREFIX}${userId}`, JSON.stringify(scoped));
}

/**
 * Remove cache financeiro residual do localStorage para o usuário informado
 * (usado no modo Supabase para evitar dados financeiros persistidos em texto plano no navegador).
 */
export function clearCachedUserData(userId?: string | null) {
  if (!userId) return;
  try {
    localStorage.removeItem(`${DATA_PREFIX}${userId}`);
  } catch {
    // ignore storage errors
  }
}

function sanitizeBackupString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\x00-\x1F\x7F]/g, ' ').trim().slice(0, maxLen) || fallback;
}

function isValidISODate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function validateBackupJSON(
  rawText: string
): { ok: true; data: UserFinancialData } | { ok: false; error: string } {
  const byteSize = new TextEncoder().encode(rawText || '').length;
  if (byteSize === 0) {
    return { ok: false, error: 'O arquivo de backup está vazio.' };
  }
  if (byteSize > MAX_BACKUP_JSON_BYTES) {
    logSecurityEvent('import_rejected', { format: 'json', reason: 'oversized' });
    return { ok: false, error: 'O arquivo de backup excede o limite máximo permitido de 5 MB.' };
  }

  let hasDangerousKey = false;
  try {
    const parsed = JSON.parse(rawText, (key, value) => {
      if (DANGEROUS_JSON_KEYS.has(key)) {
        hasDangerousKey = true;
        return undefined;
      }
      return value;
    }) as UserFinancialData;

    if (hasDangerousKey) {
      logSecurityEvent('import_rejected', { format: 'json', reason: 'dangerous_keys' });
      return {
        ok: false,
        error: 'Arquivo de backup rejeitado por conter chaves estruturais não permitidas.',
      };
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      !parsed.profile ||
      typeof parsed.profile !== 'object' ||
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.goals) ||
      !Array.isArray(parsed.investments) ||
      !Array.isArray(parsed.creditCards)
    ) {
      logSecurityEvent('import_rejected', { format: 'json', reason: 'invalid_schema' });
      return {
        ok: false,
        error:
          'Arquivo de backup inválido. Certifique-se de importar um JSON exportado pelo FinanSmart.',
      };
    }

    if (
      parsed.transactions.length > 10_000 ||
      parsed.goals.length > 200 ||
      parsed.investments.length > 500 ||
      parsed.creditCards.length > 50 ||
      (Array.isArray(parsed.cardPurchases) && parsed.cardPurchases.length > 5_000) ||
      (Array.isArray(parsed.customCategories) && parsed.customCategories.length > 200)
    ) {
      logSecurityEvent('import_rejected', { format: 'json', reason: 'collection_limit_exceeded' });
      return {
        ok: false,
        error: 'O arquivo de backup excede os limites máximos de registros suportados.',
      };
    }

    // Validação e saneamento das movimentações do backup
    const sanitizedTransactions = [];
    for (const tx of parsed.transactions) {
      if (
        !tx ||
        typeof tx !== 'object' ||
        (tx.type !== 'income' && tx.type !== 'expense') ||
        !Number.isFinite(tx.amountCents) ||
        tx.amountCents < 0 ||
        tx.amountCents > 100_000_000_000 ||
        !isValidISODate(tx.date)
      ) {
        logSecurityEvent('import_rejected', { format: 'json', reason: 'invalid_transaction' });
        return {
          ok: false,
          error: 'O backup contém movimentações com formato, data ou valor inválidos.',
        };
      }
      sanitizedTransactions.push({
        ...tx,
        id: sanitizeBackupString(tx.id, 64, generateId('tx')),
        description: sanitizeBackupString(tx.description, 140, 'Movimentação'),
        category: sanitizeBackupString(tx.category, 60, 'Outros'),
        notes: sanitizeBackupString(tx.notes, 300, ''),
        amountCents: Math.round(tx.amountCents),
      });
    }

    const sanitizedData: UserFinancialData = {
      ...parsed,
      profile: {
        ...parsed.profile,
        name: sanitizeBackupString(parsed.profile.name, 100, 'Usuário'),
        monthlyIncomeCents: Number.isFinite(parsed.profile.monthlyIncomeCents)
          ? Math.max(0, Math.round(parsed.profile.monthlyIncomeCents))
          : 0,
        initialBalanceCents: Number.isFinite(parsed.profile.initialBalanceCents)
          ? Math.round(parsed.profile.initialBalanceCents)
          : 0,
        theme: parsed.profile.theme === 'dark' ? 'dark' : 'light',
      },
      transactions: sanitizedTransactions,
      cardPurchases: Array.isArray(parsed.cardPurchases) ? parsed.cardPurchases : [],
      customCategories: Array.isArray(parsed.customCategories) ? parsed.customCategories : [],
      budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : {},
      recommendationStates:
        parsed.recommendationStates && typeof parsed.recommendationStates === 'object'
          ? parsed.recommendationStates
          : {},
      paidInvoices:
        parsed.paidInvoices && typeof parsed.paidInvoices === 'object' ? parsed.paidInvoices : {},
      invoicePayments: Array.isArray(parsed.invoicePayments) ? parsed.invoicePayments : [],
      invoiceSnapshots:
        parsed.invoiceSnapshots && typeof parsed.invoiceSnapshots === 'object'
          ? parsed.invoiceSnapshots
          : {},
    };

    return { ok: true, data: sanitizedData };
  } catch {
    logSecurityEvent('import_rejected', { format: 'json', reason: 'parse_error' });
    return { ok: false, error: 'Não foi possível ler o arquivo JSON. Verifique se está íntegro.' };
  }
}
