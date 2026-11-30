import { AuthUser, UserFinancialData } from '@/types/finance';
import { createEmptyUserData } from './userFactory';

const USERS_INDEX_KEY = 'finansmart_v1_users';
const SESSION_KEY = 'finansmart_v1_session';
const DATA_PREFIX = 'finansmart_v1_data_';
const PUBLIC_THEME_KEY = 'finansmart_v1_public_theme';
const LEGACY_DEMO_USER_ID = 'demo-sandbox-user';

interface StoredUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
}

/**
 * Gera hash SHA-256 com salt via Web Crypto API (fallback determinístico caso crypto.subtle não exista).
 */
async function hashPassword(password: string, salt: string): Promise<string> {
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

  if (name.length < 2) {
    return { ok: false, error: 'Informe seu nome completo (mínimo 2 caracteres).' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  if (params.password.length < 6) {
    return { ok: false, error: 'A senha precisa ter pelo menos 6 caracteres.' };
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

  const attemptHash = await hashPassword(params.password, found.salt);
  if (attemptHash !== found.passwordHash) {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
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

export function validateBackupJSON(
  rawText: string
): { ok: true; data: UserFinancialData } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as UserFinancialData;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.profile ||
      !Array.isArray(parsed.transactions) ||
      !Array.isArray(parsed.goals) ||
      !Array.isArray(parsed.investments) ||
      !Array.isArray(parsed.creditCards)
    ) {
      return {
        ok: false,
        error:
          'Arquivo de backup inválido. Certifique-se de importar um JSON exportado pelo FinanSmart.',
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: 'Não foi possível ler o arquivo JSON. Verifique se está íntegro.' };
  }
}
