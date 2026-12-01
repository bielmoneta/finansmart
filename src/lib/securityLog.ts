/**
 * Registro estruturado e sanitizado de eventos de segurança no cliente.
 * Mantém apenas metadados operacionais em memória (buffer circular),
 * bloqueando qualquer registro de senhas, tokens, e-mails ou valores financeiros.
 */

export type SecurityEventType =
  | 'auth_login_failed'
  | 'auth_login_throttled'
  | 'auth_signup_failed'
  | 'auth_recovery_requested'
  | 'auth_session_expired'
  | 'auth_logout'
  | 'sync_failed'
  | 'import_rejected'
  | 'validation_rejected';

export interface SecurityEventEntry {
  timestamp: string;
  event: SecurityEventType;
  meta: Record<string, string | number | boolean>;
}

const MAX_BUFFER_SIZE = 100;
const SENSITIVE_KEY_PATTERN =
  /pass|senha|token|secret|key|auth|cookie|email|mail|amount|valor|saldo|balance|cvv|card|cartao|payload|cpf|cnpj/i;
const EMAIL_VALUE_PATTERN = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const JWT_VALUE_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;

const eventBuffer: SecurityEventEntry[] = [];

export function sanitizeSecurityMeta(
  raw?: Record<string, unknown>
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, string | number | boolean> = {};

  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = '[REDACTED]';
      continue;
    }

    if (typeof value === 'boolean' || typeof value === 'number') {
      clean[key] = Number.isFinite(Number(value)) ? value : 0;
    } else if (typeof value === 'string') {
      if (EMAIL_VALUE_PATTERN.test(value) || JWT_VALUE_PATTERN.test(value)) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = value.replace(/[\x00-\x1F\x7F]/g, '').slice(0, 120);
      }
    }
  }

  return clean;
}

export function logSecurityEvent(
  event: SecurityEventType,
  meta?: Record<string, unknown>
): SecurityEventEntry {
  const entry: SecurityEventEntry = {
    timestamp: new Date().toISOString(),
    event,
    meta: sanitizeSecurityMeta(meta),
  };

  eventBuffer.push(entry);
  if (eventBuffer.length > MAX_BUFFER_SIZE) {
    eventBuffer.shift();
  }

  return entry;
}

export function getRecentSecurityEvents(): readonly SecurityEventEntry[] {
  return [...eventBuffer];
}

export function clearSecurityEventLog(): void {
  eventBuffer.length = 0;
}
