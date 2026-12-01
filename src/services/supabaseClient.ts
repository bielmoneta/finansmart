import { AuthUser, UserFinancialData } from '@/types/finance';
import { createEmptyUserData } from './userFactory';
import { getPublicTheme } from './storage';
import { logSecurityEvent } from '@/lib/securityLog';

const SUPABASE_SESSION_KEY = 'finansmart_v1_supabase_session';
const MAX_WORKSPACE_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MB (espelha constraint no PostgreSQL)

export interface SupabaseSession {
  access_token: string;
  refresh_token: string;
  expires_at: number; // unix seconds
  user: AuthUser;
}

function getConfig(): { url: string; anonKey: string } | null {
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseEnabled(): boolean {
  return getConfig() !== null;
}

function baseHeaders(anonKey: string, accessToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: anonKey,
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

function getSafeRedirectUrl(path: '/dashboard' | '/recuperar-senha'): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const originUrl = new URL(window.location.origin);
    const isHttps = originUrl.protocol === 'https:';
    const isLocalDev =
      originUrl.protocol === 'http:' &&
      (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1');
    if (!isHttps && !isLocalDev) return null;
    return `${originUrl.origin}${path}`;
  } catch {
    return null;
  }
}

export function translateAuthError(message: string): string {
  const lower = (message || '').toLowerCase();
  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirme seu e-mail pelo link enviado antes de entrar.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Já existe uma conta cadastrada com este e-mail.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak_password')) {
    return 'A senha não atende aos requisitos mínimos de segurança (mínimo 8 caracteres).';
  }
  if (lower.includes('same_password') || lower.includes('different from the old password')) {
    return 'A nova senha precisa ser diferente da senha anterior.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    return 'Informe um endereço de e-mail válido.';
  }
  if (lower.includes('expired') || lower.includes('invalid token') || lower.includes('otp_expired')) {
    return 'O link de verificação expirou ou é inválido. Solicite um novo link.';
  }
  return 'Não foi possível concluir a operação. Verifique os dados informados e tente novamente.';
}

function mapSupabaseUser(rawUser: {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata?: { name?: string };
}): AuthUser {
  const email = rawUser.email || '';
  const fallbackName = email.split('@')[0] || 'Usuário';
  return {
    id: rawUser.id,
    name: rawUser.user_metadata?.name?.trim() || fallbackName,
    email,
    createdAt: rawUser.created_at || new Date().toISOString(),
  };
}

export function readStoredSupabaseSession(): SupabaseSession | null {
  try {
    const raw = localStorage.getItem(SUPABASE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SupabaseSession;
    if (!parsed?.access_token || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSupabaseSession(session: SupabaseSession | null) {
  if (!session) {
    localStorage.removeItem(SUPABASE_SESSION_KEY);
  } else {
    localStorage.setItem(SUPABASE_SESSION_KEY, JSON.stringify(session));
  }
}

/**
 * Extrai tokens de callback de autenticação/recuperação de senha da URL hash (#access_token=...&type=recovery).
 */
export function parseSupabaseHashCallback(): {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  type: string;
} | null {
  if (typeof window === 'undefined' || !window.location.hash) return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken: params.get('refresh_token') || '',
    expiresIn: Number(params.get('expires_in') || 3600),
    type: params.get('type') || '',
  };
}

export async function supabaseFetchUser(accessToken: string): Promise<AuthUser | null> {
  const cfg = getConfig();
  if (!cfg) return null;
  const res = await fetch(`${cfg.url}/auth/v1/user`, {
    headers: baseHeaders(cfg.anonKey, accessToken),
  });
  if (!res.ok) return null;
  const json = await res.json();
  if (!json?.id) return null;
  return mapSupabaseUser(json);
}

export async function supabaseRefreshSession(
  refreshToken: string
): Promise<SupabaseSession | null> {
  const cfg = getConfig();
  if (!cfg || !refreshToken) return null;
  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: baseHeaders(cfg.anonKey),
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.access_token || !data?.user?.id) return null;
    const session: SupabaseSession = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || refreshToken,
      expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
      user: mapSupabaseUser(data.user),
    };
    saveStoredSupabaseSession(session);
    return session;
  } catch {
    return null;
  }
}

export async function getValidSupabaseSession(): Promise<SupabaseSession | null> {
  const current = readStoredSupabaseSession();
  if (!current) return null;
  const now = Math.floor(Date.now() / 1000);
  if (current.expires_at > now + 60) {
    return current;
  }
  const refreshed = await supabaseRefreshSession(current.refresh_token);
  if (!refreshed) {
    saveStoredSupabaseSession(null);
    logSecurityEvent('auth_session_expired', { reason: 'refresh_failed' });
    return null;
  }
  return refreshed;
}

export async function supabaseSignUp(params: {
  name: string;
  email: string;
  password: string;
}): Promise<
  | { ok: true; user: AuthUser; session: SupabaseSession | null; requiresEmailConfirmation: boolean }
  | { ok: false; error: string }
> {
  const cfg = getConfig();
  if (!cfg) return { ok: false, error: 'Supabase não configurado.' };

  try {
    const redirectTo = getSafeRedirectUrl('/dashboard');
    const signupEndpoint = redirectTo
      ? `${cfg.url}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`
      : `${cfg.url}/auth/v1/signup`;
    const res = await fetch(signupEndpoint, {
      method: 'POST',
      headers: baseHeaders(cfg.anonKey),
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        password: params.password,
        data: { name: params.name.trim().slice(0, 100) },
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      logSecurityEvent('auth_signup_failed', { status: res.status });
      return {
        ok: false,
        error: translateAuthError(json?.msg || json?.error_description || json?.message),
      };
    }

    const rawUser = json?.user || json;
    if (!rawUser?.id) {
      return { ok: false, error: 'Não foi possível concluir o cadastro.' };
    }
    const authUser = mapSupabaseUser(rawUser);

    if (json?.access_token) {
      const session: SupabaseSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token || '',
        expires_at: Math.floor(Date.now() / 1000) + Number(json.expires_in || 3600),
        user: authUser,
      };
      saveStoredSupabaseSession(session);
      return { ok: true, user: authUser, session, requiresEmailConfirmation: false };
    }

    return { ok: true, user: authUser, session: null, requiresEmailConfirmation: true };
  } catch {
    return {
      ok: false,
      error: 'Falha de conexão com o servidor de autenticação. Tente novamente.',
    };
  }
}

export async function supabaseSignIn(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; session: SupabaseSession } | { ok: false; error: string }> {
  const cfg = getConfig();
  if (!cfg) return { ok: false, error: 'Supabase não configurado.' };

  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: baseHeaders(cfg.anonKey),
      body: JSON.stringify({
        email: params.email.trim().toLowerCase(),
        password: params.password,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.access_token || !json?.user?.id) {
      logSecurityEvent('auth_login_failed', { mode: 'supabase', status: res.status });
      return {
        ok: false,
        error: translateAuthError(json?.msg || json?.error_description || json?.message),
      };
    }

    const session: SupabaseSession = {
      access_token: json.access_token,
      refresh_token: json.refresh_token || '',
      expires_at: Math.floor(Date.now() / 1000) + Number(json.expires_in || 3600),
      user: mapSupabaseUser(json.user),
    };
    saveStoredSupabaseSession(session);
    return { ok: true, session };
  } catch {
    return { ok: false, error: 'Falha de conexão ao autenticar. Verifique sua internet.' };
  }
}

export async function supabaseSignOut(): Promise<void> {
  const cfg = getConfig();
  const session = readStoredSupabaseSession();
  saveStoredSupabaseSession(null);
  if (!cfg || !session?.access_token) return;

  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: 'POST',
      headers: baseHeaders(cfg.anonKey, session.access_token),
    });
  } catch {
    // Sessão local já removida
  }
}

export async function supabaseSendPasswordReset(
  email: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = getConfig();
  if (!cfg) {
    return {
      ok: false,
      error:
        'A recuperação de senha por e-mail requer o Supabase Auth configurado nas variáveis de ambiente.',
    };
  }

  try {
    const redirectTo = getSafeRedirectUrl('/recuperar-senha');
    const recoverEndpoint = redirectTo
      ? `${cfg.url}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`
      : `${cfg.url}/auth/v1/recover`;
    const res = await fetch(recoverEndpoint, {
      method: 'POST',
      headers: baseHeaders(cfg.anonKey),
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    logSecurityEvent('auth_recovery_requested', { status: res.status });
    if (res.status === 429) {
      return {
        ok: false,
        error: 'Muitas solicitações seguidas. Aguarde alguns instantes e tente novamente.',
      };
    }
    if (!res.ok && res.status >= 500) {
      return {
        ok: false,
        error: 'Serviço temporariamente indisponível. Tente novamente em alguns instantes.',
      };
    }
    // Resposta neutra para evitar enumeração de contas cadastradas
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível enviar o e-mail de recuperação agora.' };
  }
}

export async function supabaseUpdatePassword(
  accessToken: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cfg = getConfig();
  if (!cfg) return { ok: false, error: 'Supabase não configurado.' };

  try {
    const res = await fetch(`${cfg.url}/auth/v1/user`, {
      method: 'PUT',
      headers: baseHeaders(cfg.anonKey, accessToken),
      body: JSON.stringify({ password: newPassword }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: translateAuthError(json?.msg || json?.error_description || json?.message),
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Falha ao atualizar a senha. Tente novamente.' };
  }
}

/**
 * Carrega o workspace financeiro isolado do usuário autenticado via PostgREST (RLS ativo: auth.uid() = user_id).
 */
export async function supabaseLoadUserData(
  session: SupabaseSession
): Promise<UserFinancialData> {
  const cfg = getConfig();
  const empty = createEmptyUserData({
    ownerUserId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    theme: getPublicTheme(),
  });
  if (!cfg) return empty;

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/user_financial_workspaces?user_id=eq.${encodeURIComponent(
        session.user.id
      )}&select=payload`,
      {
        headers: baseHeaders(cfg.anonKey, session.access_token),
      }
    );

    if (!res.ok) {
      return empty;
    }

    const rows = (await res.json()) as { payload?: UserFinancialData }[];
    if (Array.isArray(rows) && rows.length > 0 && rows[0]?.payload?.profile) {
      const payload = rows[0].payload;
      return {
        ...empty,
        ...payload,
        ownerUserId: session.user.id,
        profile: {
          ...empty.profile,
          ...payload.profile,
          email: session.user.email,
        },
      };
    }

    // Novo usuário: persiste estado inicial 100% zerado vinculado ao auth.uid()
    await supabaseSaveUserData(session, empty);
    return empty;
  } catch {
    return empty;
  }
}

/**
 * Persiste o estado financeiro do usuário autenticado no PostgreSQL do Supabase com UPSERT protegido por RLS.
 */
export async function supabaseSaveUserData(
  session: SupabaseSession,
  data: UserFinancialData
): Promise<boolean> {
  const cfg = getConfig();
  if (!cfg) return false;

  try {
    const scopedPayload = { ...data, ownerUserId: session.user.id };
    const serialized = JSON.stringify({
      user_id: session.user.id,
      payload: scopedPayload,
      updated_at: new Date().toISOString(),
    });
    const byteLength = new TextEncoder().encode(serialized).length;
    if (byteLength > MAX_WORKSPACE_PAYLOAD_BYTES) {
      logSecurityEvent('sync_failed', { reason: 'payload_limit_exceeded' });
      return false;
    }

    const sendSave = (accessToken: string) =>
      fetch(`${cfg.url}/rest/v1/user_financial_workspaces?on_conflict=user_id`, {
        method: 'POST',
        keepalive: byteLength < 60_000,
        headers: {
          ...baseHeaders(cfg.anonKey, accessToken),
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: serialized,
      });

    let res = await sendSave(session.access_token);

    // Se o access_token expirou durante a sessão, renova automaticamente e tenta novamente uma vez
    if (res.status === 401 && session.refresh_token) {
      const refreshed = await supabaseRefreshSession(session.refresh_token);
      if (refreshed) {
        res = await sendSave(refreshed.access_token);
      }
    }

    if (!res.ok) {
      logSecurityEvent('sync_failed', { status: res.status });
    }
    return res.ok;
  } catch {
    logSecurityEvent('sync_failed', { reason: 'network_error' });
    return false;
  }
}
