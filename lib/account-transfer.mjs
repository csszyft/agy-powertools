import { extractCredentialMeta } from './credential-vault.mjs';

export const ACCOUNT_EXPORT_FORMAT = 'agy-powertools-accounts';
export const ACCOUNT_EXPORT_VERSION = 1;
export const ACCOUNT_IMPORT_MAX_CHARS = 1024 * 1024;

const EMAIL_RE = /^[^\s@"\\]+@[^\s@"\\]+\.[^\s@"\\]+$/;

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && EMAIL_RE.test(email) ? email : '';
}

export function maskRefreshToken(token) {
  if (typeof token !== 'string' || !token) return '';
  if (token.length <= 10) return '***';
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}

export function inspectAccountCredential(credential, email) {
  let envelope;
  try {
    if (typeof credential === 'string') envelope = JSON.parse(credential.trim());
  } catch { /* Parse errors can contain credential contents. */ }
  const token = envelope?.token;
  const maskedToken = maskRefreshToken(token?.refresh_token);
  if (!email || !token || typeof token.refresh_token !== 'string' || !token.refresh_token.trim() ||
      typeof token.access_token !== 'string' || !token.access_token.trim() ||
      typeof token.token_type !== 'string' || !token.token_type.trim() ||
      typeof token.expiry !== 'string' || !token.expiry.trim() ||
      (token.expires_in !== undefined && !Number.isFinite(token.expires_in)) ||
      typeof envelope.auth_method !== 'string' || !envelope.auth_method.trim() ||
      (envelope.writer_id !== undefined && typeof envelope.writer_id !== 'string') ||
      normalizeEmail(envelope.id_token_email) !== email) {
    return { status: 'invalid-format', maskedToken };
  }
  const meta = extractCredentialMeta(credential);
  if (meta.email !== email || !meta.refreshHash) return { status: 'invalid-format', maskedToken };
  return { email, credential, maskedToken, refreshHash: meta.refreshHash };
}

function hasRefreshTokenOnly(entry) {
  const token = entry?.refresh_token ?? entry?.token?.refresh_token;
  return entry?.credential == null && typeof token === 'string' && Boolean(token.trim());
}

export function parseAccountImport(input) {
  if (typeof input !== 'string') return { error: 'invalid-format' };
  if (input.length > ACCOUNT_IMPORT_MAX_CHARS) return { error: 'input-too-large' };
  const trimmed = input.trim();
  if (trimmed.startsWith('1//')) return { error: 'refresh-token-only' };
  let parsed;
  try { parsed = JSON.parse(trimmed); } catch { return { error: 'invalid-format' }; }
  const candidates = Array.isArray(parsed?.accounts) ? parsed.accounts : Array.isArray(parsed) ? parsed : [parsed];
  const isAccountExport = parsed?.format === ACCOUNT_EXPORT_FORMAT && parsed.version === ACCOUNT_EXPORT_VERSION &&
    Array.isArray(parsed.accounts) && parsed.accounts.length > 0;
  if (candidates.length && candidates.every(hasRefreshTokenOnly)) return { error: 'refresh-token-only' };
  if (!isAccountExport) return { error: 'invalid-format' };

  const emails = new Set();
  const refreshHashes = new Set();
  return {
    entries: parsed.accounts.map(entry => {
      const email = normalizeEmail(entry?.email);
      if (hasRefreshTokenOnly(entry)) {
        return { email, status: 'refresh-token-only', maskedToken: maskRefreshToken(entry.refresh_token ?? entry.token.refresh_token) };
      }
      const inspected = inspectAccountCredential(entry?.credential, email);
      if (inspected.status) return { ...inspected, email };
      const { maskedToken, refreshHash } = inspected;
      if (emails.has(email) || refreshHashes.has(refreshHash)) return { email, status: 'duplicate', maskedToken };
      emails.add(email);
      refreshHashes.add(refreshHash);
      return inspected;
    })
  };
}
