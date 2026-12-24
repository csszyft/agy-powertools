import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyAnchorEdits, applyModule } from '../lib/patch-utils.mjs';
import { superseded } from '../support/patch-scopes.mjs';

const marker = '/* __AGY_JWT_VAULT_AND_AUTH_RECOVERY_V1__ */';
const edited = (text, edits) => applyAnchorEdits(text, { edits });

const LOCALE_TRANSLATIONS = {
  de: {
    'Account recovery': 'Kontowiederherstellung',
    'Saved local accounts': 'Gespeicherte lokale Konten',
    'Expired': 'Abgelaufen',
    'Restoring…': 'Wird wiederhergestellt…',
    'Pause auto-switch': 'Automatischen Wechsel pausieren'
  },
  es: {
    'Account recovery': 'Recuperación de cuenta',
    'Saved local accounts': 'Cuentas locales guardadas',
    'Expired': 'Caducada',
    'Restoring…': 'Restaurando…',
    'Pause auto-switch': 'Pausar cambio automático'
  },
  fr: {
    'Account recovery': 'Récupération de compte',
    'Saved local accounts': 'Comptes locaux enregistrés',
    'Expired': 'Expiré',
    'Restoring…': 'Restauration…',
    'Pause auto-switch': 'Mettre en pause le basculement automatique'
  },
  ja: {
    'Account recovery': 'アカウント復旧',
    'Saved local accounts': '保存済みローカルアカウント',
    'Expired': '期限切れ',
    'Restoring…': '切替復元中…',
    'Pause auto-switch': '自動切り替えを一時停止'
  },
  ko: {
    'Account recovery': '계정 복구',
    'Saved local accounts': '저장된 로컬 계정',
    'Expired': '만료됨',
    'Restoring…': '복원 중…',
    'Pause auto-switch': '자동 전환 일시중지'
  },
  'pt-BR': {
    'Account recovery': 'Recuperação de conta',
    'Saved local accounts': 'Contas locais salvas',
    'Expired': 'Expirada',
    'Restoring…': 'Restaurando…',
    'Pause auto-switch': 'Pausar troca automática'
  },
  ru: {
    'Account recovery': 'Восстановление аккаунта',
    'Saved local accounts': 'Сохраненные локальные аккаунты',
    'Expired': 'Истек',
    'Restoring…': 'Восстановление…',
    'Pause auto-switch': 'Приостановить автопереключение'
  },
  th: {
    'Account recovery': 'กู้คืนบัญชี',
    'Saved local accounts': 'บัญชีในเครื่องที่บันทึกไว้',
    'Expired': 'หมดอายุ',
    'Restoring…': 'กำลังสลับกลับ…',
    'Pause auto-switch': 'หยุดการสลับอัตโนมัติชั่วคราว'
  },
  tr: {
    'Account recovery': 'Hesap kurtarma',
    'Saved local accounts': 'Kayıtlı yerel hesaplar',
    'Expired': 'Süresi doldu',
    'Restoring…': 'Geri yükleniyor…',
    'Pause auto-switch': 'Otomatik geçişi duraklat'
  },
  vi: {
    'Account recovery': 'Khôi phục tài khoản',
    'Saved local accounts': 'Tài khoản cục bộ đã lưu',
    'Expired': 'Đã hết hạn',
    'Restoring…': 'Đang khôi phục…',
    'Pause auto-switch': 'Tạm dừng tự động chuyển'
  }
};

function credentialVault(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if ((text.includes('export function extractJwtEmail(') || text.includes('import { extractJwtEmail,'))
      && text.includes('private static string ExtractJwtEmail(')) {
    return superseded('Native credential vault already decodes JWT id_token email in JS and C#');
  }
  return edited(text, [
    ['vault-jwt-js-helper', `function decodeStrictBase64(encoded) {
  const compact = String(encoded || '').replace(/\\s+/g, '');
  if (!compact || !BASE64_BODY_RE.test(compact)) return null;
  const decoded = Buffer.from(compact, 'base64');
  return decoded.length ? decoded : null;
}`,
      `${marker}
const MAX_JWT_LENGTH = 16384;

function decodeStrictBase64(encoded) {
  const compact = String(encoded || '').replace(/\\s+/g, '');
  if (!compact || !BASE64_BODY_RE.test(compact)) return null;
  const decoded = Buffer.from(compact, 'base64');
  return decoded.length ? decoded : null;
}

export function extractJwtEmail(jwt) {
  if (typeof jwt !== 'string') return '';
  const trimmed = jwt.trim();
  if (!trimmed || trimmed.length > MAX_JWT_LENGTH) return '';
  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
  const b64url = parts[1];
  if (b64url.length % 4 === 1) return '';
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const payloadBuf = decodeStrictBase64(b64);
  if (!payloadBuf) return '';
  try {
    const parsed = JSON.parse(payloadBuf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
    return normalizeEmail(parsed.email);
  } catch {
    return '';
  } finally {
    payloadBuf.fill(0);
  }
}`],
    ['vault-jwt-js-fallback', `    if (parsed && typeof parsed === 'object') {
      let email = normalizeEmail(parsed.id_token_email);`,
      `    if (parsed && typeof parsed === 'object') {
      let email = normalizeEmail(parsed.id_token_email);
      if (!email) {
        email = extractJwtEmail(parsed.id_token)
          || (parsed.token && typeof parsed.token === 'object' ? extractJwtEmail(parsed.token.id_token) : '');
      }`],
    ['vault-jwt-cs-helper', '  private static string ExtractEmailDepth(string text, int depth) {',
      `  private static string ExtractJwtEmail(string jwt) {
    if (string.IsNullOrEmpty(jwt)) return "";
    string trimmed = jwt.Trim();
    if (trimmed.Length == 0 || trimmed.Length > 16384) return "";
    string[] parts = trimmed.Split('.');
    if (parts.Length != 3 || string.IsNullOrEmpty(parts[0]) || string.IsNullOrEmpty(parts[1]) || string.IsNullOrEmpty(parts[2])) return "";
    string b64url = parts[1];
    int mod = b64url.Length % 4;
    if (mod == 1) return "";
    string b64 = b64url.Replace('-', '+').Replace('_', '/');
    if (mod == 2) b64 += "==";
    else if (mod == 3) b64 += "=";
    byte[] payloadBytes = null;
    try {
      payloadBytes = Convert.FromBase64String(b64);
      if (payloadBytes == null || payloadBytes.Length == 0) return "";
      var payload = ParseObject(System.Text.Encoding.UTF8.GetString(payloadBytes));
      if (payload == null) return "";
      object emailField;
      if (payload.TryGetValue("email", out emailField)) {
        string email = (emailField as string ?? "").Trim();
        if (IsSafeEmail(email)) return email.ToLowerInvariant();
      }
    } catch {} finally {
      if (payloadBytes != null) Array.Clear(payloadBytes, 0, payloadBytes.Length);
    }
    return "";
  }

  private static string ExtractEmailDepth(string text, int depth) {`],
    ['vault-jwt-cs-fallback', `      string direct = (field as string ?? "").Trim();
      if (IsSafeEmail(direct)) return direct.ToLowerInvariant();
    }
    if (depth < 2 && data.TryGetValue("token", out field)) {`,
      `      string direct = (field as string ?? "").Trim();
      if (IsSafeEmail(direct)) return direct.ToLowerInvariant();
    }
    if (data.TryGetValue("id_token", out field)) {
      string jwtEmail = ExtractJwtEmail(field as string);
      if (!string.IsNullOrEmpty(jwtEmail)) return jwtEmail;
    }
    if (data.TryGetValue("token", out field)) {
      var tokenObj = field as Dictionary<string, object>;
      object nestedIdToken;
      if (tokenObj != null && tokenObj.TryGetValue("id_token", out nestedIdToken)) {
        string jwtEmail = ExtractJwtEmail(nestedIdToken as string);
        if (!string.IsNullOrEmpty(jwtEmail)) return jwtEmail;
      }
    }
    if (depth < 2 && data.TryGetValue("token", out field)) {`]
  ]);
}

function sshAccount(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('function extractJwtEmail(') && text.includes('extractJwtEmail(parsed.id_token')) {
    return superseded('Native ssh-account already decodes JWT id_token email');
  }
  return edited(text, [
    ['ssh-jwt-helper', `function decodeStrictBase64(encoded) {
  const compact = String(encoded || '').replace(/\\s+/g, '');
  if (!compact || !BASE64_BODY_RE.test(compact)) return null;
  const decoded = Buffer.from(compact, 'base64');
  return decoded.length ? decoded : null;
}`,
      `${marker}
const MAX_JWT_LENGTH = 16384;

function decodeStrictBase64(encoded) {
  const compact = String(encoded || '').replace(/\\s+/g, '');
  if (!compact || !BASE64_BODY_RE.test(compact)) return null;
  const decoded = Buffer.from(compact, 'base64');
  return decoded.length ? decoded : null;
}

function extractJwtEmail(jwt) {
  if (typeof jwt !== 'string') return '';
  const trimmed = jwt.trim();
  if (!trimmed || trimmed.length > MAX_JWT_LENGTH) return '';
  const parts = trimmed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '';
  const b64url = parts[1];
  if (b64url.length % 4 === 1) return '';
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const payloadBuf = decodeStrictBase64(b64);
  if (!payloadBuf) return '';
  try {
    const parsed = JSON.parse(payloadBuf.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return '';
    return normalizeEmail(parsed.email);
  } catch {
    return '';
  } finally {
    payloadBuf.fill(0);
  }
}`],
    ['ssh-jwt-fallback', `    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      let email = normalizeEmail(parsed.id_token_email || parsed.email);`,
      `    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      let email = normalizeEmail(parsed.id_token_email || parsed.email);
      if (!email) {
        email = extractJwtEmail(parsed.id_token)
          || (parsed.token && typeof parsed.token === 'object' ? extractJwtEmail(parsed.token.id_token) : '');
      }`]
  ]);
}

function accounts(text, { sshExportsJwt = false } = {}) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('function sanitizeLastSwitch(') && text.includes('forceOverridePending = false') && text.includes('quarantineFailedTarget') && text.includes('MAX_AUTO_FAILOVER_COUNT')) {
    return superseded('Native accounts store already includes lastSwitch, activeCredentialEmail, forceOverridePending, and auto-failover quarantine');
  }
  const hasRtImport = text.includes('export function parseRefreshTokenInput(');
  return edited(text, [
    ['acct-import-jwt', /^import \{ ACTIVE_TARGET,(?: clearStandaloneDictationToken,)? createCredentialVault \} from '\.\/credential-vault\.mjs';$/m,
      line => sshExportsJwt
        ? `${marker}\n${line}\nimport { extractJwtEmail } from './ssh-account.mjs';`
        : `${marker}\n${line.replace('createCredentialVault }', 'createCredentialVault, extractJwtEmail }')}`],
    ['acct-max-auto-failover', 'const AUTO_SWITCH_COOLDOWN_MS = 120 * 1000;',
      'const AUTO_SWITCH_COOLDOWN_MS = 120 * 1000;\nconst MAX_AUTO_FAILOVER_COUNT = 2;'],
    ...(hasRtImport ? [
      ['acct-rt-jwt-email', "  const email = EMAIL_RE.test(rawEmail) ? normalizeEmail(rawEmail) : '';",
        `  const email = EMAIL_RE.test(rawEmail)
    ? normalizeEmail(rawEmail)
    : (extractJwtEmail(parsed.id_token)
      || extractJwtEmail(tokenObj?.id_token)
      || extractJwtEmail(credsObj?.id_token)
      || extractJwtEmail(credsTokenObj?.id_token)
      || '');`]
    ] : []),
    ['acct-sanitize-last-switch', 'function sanitizePendingSwitch(value) {',
      `const LAST_SWITCH_OUTCOMES = new Set(['pending', 'confirmed', 'unauthenticated', 'failed']);

function sanitizeLastSwitch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const targetId = typeof value.targetId === 'string' ? value.targetId : '';
  const targetEmail = typeof value.targetEmail === 'string' ? value.targetEmail : '';
  if (!targetId && !targetEmail) return null;
  return {
    fromId: typeof value.fromId === 'string' ? value.fromId : '',
    fromEmail: typeof value.fromEmail === 'string' ? value.fromEmail : '',
    targetId,
    targetEmail,
    atMs: Number.isFinite(value.atMs) ? value.atMs : 0,
    switchId: typeof value.switchId === 'string' ? value.switchId : '',
    outcome: LAST_SWITCH_OUTCOMES.has(value.outcome) ? value.outcome : 'pending',
    auto: value.auto === true,
    autoFailoverCount: Number.isInteger(value.autoFailoverCount) && value.autoFailoverCount >= 0 ? value.autoFailoverCount : 0
  };
}

function sanitizePendingSwitch(value) {`],
    ['acct-load-last-switch', /^( +)pendingSwitch: sanitizePendingSwitch\(parsed\.pendingSwitch\),$/m,
      (hit, indent) => `${hit}\n${indent}lastSwitch: sanitizeLastSwitch(parsed.lastSwitch),`],
    ...(text.includes('      pendingSwitch: null,\n      lastAutoSwitchAtMs: 0,') ? [[
      'acct-default-last-switch', '      pendingSwitch: null,\n      lastAutoSwitchAtMs: 0,',
      '      pendingSwitch: null,\n      lastSwitch: null,\n      lastAutoSwitchAtMs: 0,'
    ]] : []),
    ['acct-snapshot-read', '    const cap = vaultCapability();\n    return clone({\n      activeId: state.activeId,',
      `    const cap = vaultCapability();
    let activeCredentialEmail = '';
    if (cap.supported) {
      try {
        const info = readActiveInfo();
        if (info?.exists && !info.unavailable && info.email) {
          activeCredentialEmail = normalizeEmail(info.email);
        }
      } catch {}
    }
    return clone({
      activeId: state.activeId,`],
    ['acct-snapshot-fields', '      lastAutoSwitchAtMs: state.lastAutoSwitchAtMs || 0,',
      `      activeCredentialEmail,
      lastSwitch: state.lastSwitch || null,
      lastAutoSwitchAtMs: state.lastAutoSwitchAtMs || 0,`],
    ['acct-last-switch-helpers', `  function clearFailedSwitch(state, pending, { resetAutoCooldown = false } = {}) {
    state.pendingSwitch = null;`,
      `  function isPendingSwitchLaunched(pending) {
    if (!pending?.switchId) return false;
    const receipt = readSwitchReceipt(pending);
    return Boolean(
      receipt?.state === 'launched' &&
      (!receipt.appliedSwitchId || receipt.appliedSwitchId === pending.switchId)
    );
  }

  function buildLastSwitch(state, target, ts, switchId = '', { auto = false, autoFailoverCount = 0 } = {}) {
    const directFrom = state.accounts.find(a => a.id === state.activeId && a.id !== target.id) || null;
    const prevUnconfirmed = Boolean(state.lastSwitch && state.lastSwitch.outcome !== 'confirmed');
    const preservedFrom = (!directFrom || (prevUnconfirmed && state.lastSwitch.targetId === state.activeId))
      && prevUnconfirmed
      && state.lastSwitch.fromId
      && state.lastSwitch.fromId !== target.id
      ? (state.accounts.find(a => a.id === state.lastSwitch.fromId && a.hasCredential && !a.disabled && !a.quarantined) || null)
      : null;
    const fromAccount = preservedFrom || directFrom;
    return {
      fromId: fromAccount?.id || '',
      fromEmail: fromAccount?.email || '',
      targetId: target.id,
      targetEmail: target.email,
      atMs: ts,
      switchId: typeof switchId === 'string' ? switchId : '',
      outcome: 'pending',
      auto: Boolean(auto),
      autoFailoverCount: auto && Number.isInteger(autoFailoverCount) && autoFailoverCount >= 0 ? autoFailoverCount : 0
    };
  }

  function quarantineFailedTarget(state, pending) {
    if (!pending?.targetId) return;
    const failedTarget = state.accounts.find(a => a.id === pending.targetId);
    if (!failedTarget) return;
    let saved = {};
    if (vaultCapability().supported) {
      try { saved = readSavedInfo(failedTarget.id); } catch {}
    }
    failedTarget.quarantined = true;
    failedTarget.hasCredential = false;
    failedTarget.invalidCredHash = saved.hash || failedTarget.credHash || failedTarget.invalidCredHash || '';
    failedTarget.invalidRefreshHash = saved.refreshHash || failedTarget.refreshHash || failedTarget.invalidRefreshHash || '';
  }

  function clearFailedSwitch(state, pending, { resetAutoCooldown = false, outcome = 'failed' } = {}) {
    state.pendingSwitch = null;
    if (
      state.lastSwitch &&
      LAST_SWITCH_OUTCOMES.has(outcome) &&
      (!pending?.switchId || !state.lastSwitch.switchId || state.lastSwitch.switchId === pending.switchId || state.lastSwitch.targetId === pending.targetId)
    ) {
      state.lastSwitch.outcome = outcome;
    }`],
    ['acct-list-async-prefetch', '      return withVaultRead({ cap }, () => store.list());',
      `      const read = { cap };
      if (cap.supported && typeof vault.inspectManyAsync === 'function') {
        read.items = await vault.inspectManyAsync([ACTIVE_TARGET]);
      }
      return withVaultRead(read, () => store.list());`],
    ['acct-sync-fail-outcome', `        const fail = reason => {
          clearFailedSwitch(state, pending);`,
      `        const fail = reason => {
          if (applied && !EMAIL_RE.test(cleanEmail) && reason === 'switch-confirmation-timeout') {
            quarantineFailedTarget(state, pending);
          }
          clearFailedSwitch(state, pending, {
            outcome: !EMAIL_RE.test(cleanEmail) && reason === 'switch-confirmation-timeout' ? 'unauthenticated' : 'failed'
          });`],
    ['acct-sync-unauth-outcome', /          if \((?:settled|applied && ts - restoredAt >= DESKTOP_AUTH_SETTLE_MS) && verifiedActiveInfo\?\.exists &&\s+!verifiedActiveInfo\.unavailable\) return fail\('desktop-credential-mismatch'\);/,
      hit => `${hit}
          if (applied && ts - restoredAt >= DESKTOP_AUTH_SETTLE_MS && !EMAIL_RE.test(cleanEmail)${text.includes('target?.unverified && settled') ? ' && !target?.unverified' : ''}) {
            quarantineFailedTarget(state, pending);
            clearFailedSwitch(state, pending, { outcome: 'unauthenticated' });
            return clone({ ...snapshotResponse(state), confirmedQuotaEmail: '', canRecordQuota: false });
          }`],
    ['acct-sync-unauth-state', `      if (!EMAIL_RE.test(cleanEmail)) {
        return clone({ ...snapshotResponse(state), confirmedQuotaEmail: '', canRecordQuota: false });
      }`,
      `      if (!EMAIL_RE.test(cleanEmail)) {
        let stateDirty = false;
        if (pending && !pending.switchId && ts - pending.atMs >= PENDING_SWITCH_TTL_MS) {
          quarantineFailedTarget(state, pending);
          state.pendingSwitch = null;
          if (state.lastSwitch && state.lastSwitch.outcome === 'pending') {
            state.lastSwitch.outcome = 'unauthenticated';
          }
          stateDirty = true;
        } else if (!state.pendingSwitch && state.lastSwitch && state.lastSwitch.outcome === 'pending') {
          state.lastSwitch.outcome = 'unauthenticated';
          stateDirty = true;
        }
        if (stateDirty) writeState(state);
        return clone({ ...snapshotResponse(state), confirmedQuotaEmail: '', canRecordQuota: false });
      }`],
    ['acct-sync-confirm-outcome', `      if (confirmingSwitch) state.pendingSwitch = null;
      writeState(state);`,
      `      if (confirmingSwitch) state.pendingSwitch = null;
      if (state.lastSwitch && (confirmingSwitch || emailMatches(cleanEmail, state.lastSwitch.targetEmail))) {
        state.lastSwitch.outcome = 'confirmed';
        state.lastSwitch.autoFailoverCount = 0;
      }
      writeState(state);`],
    ['acct-complete-last-switch', `      target.lastUsedAtMs = ts;
      if (!deferredRestore) state.activeId = target.id;
      if (targetSaved.hash) target.credHash = targetSaved.hash;
      state.pendingSwitch = buildPendingSwitch(target, ts, deferredRestore);`,
      `      target.lastUsedAtMs = ts;
      const nextPending = buildPendingSwitch(target, ts, deferredRestore);
      state.lastSwitch = buildLastSwitch(state, target, ts, nextPending?.switchId || '');
      if (!deferredRestore) state.activeId = target.id;
      if (targetSaved.hash) target.credHash = targetSaved.hash;
      state.pendingSwitch = nextPending;`],
    ['acct-switch-sig-override', /    switchAccount\(accountId, \{ auto = false, triggerRelaunch = true(?:, restorePrevious = false)?/, hit => hit + ', forceOverridePending = false'],
    ['acct-switch-same-target', 'target.id === state.activeId && !state.pendingSwitch) {',
      'target.id === state.activeId && !state.pendingSwitch && !forceOverridePending) {'],
    ['acct-switch-pending-override', `      const hasLivePendingSwitch = deferredRestore ? hasLiveDeferredSwitch(state, ts)
        : Boolean(state.pendingSwitch && ts - state.pendingSwitch.atMs < PENDING_SWITCH_TTL_MS);
      if (deferredRestore && hasLivePendingSwitch) {`,
      `      const hadPendingSwitch = Boolean(state.pendingSwitch);
      const canOverridePending = Boolean(forceOverridePending === true || isPendingSwitchLaunched(state.pendingSwitch));
      let hasLivePendingSwitch = deferredRestore ? hasLiveDeferredSwitch(state, ts)
        : Boolean(state.pendingSwitch && ts - state.pendingSwitch.atMs < PENDING_SWITCH_TTL_MS);
      if (hasLivePendingSwitch && canOverridePending) {
        state.pendingSwitch = null;
        hasLivePendingSwitch = false;
      }
      if (deferredRestore && hasLivePendingSwitch) {`],
    ['acct-switch-cooldown-failover', `      if (auto && state.lastAutoSwitchAtMs && ts - state.lastAutoSwitchAtMs < AUTO_SWITCH_COOLDOWN_MS) {
        throw new Error('自动切换冷却中');
      }`,
      `      const isAutoFailover = Boolean(
        auto &&
        state.lastSwitch &&
        state.lastSwitch.auto === true &&
        (state.lastSwitch.outcome === 'unauthenticated' ||
          (forceOverridePending === true && state.lastSwitch.outcome === 'pending'))
      );
      const nextAutoFailoverCount = isAutoFailover ? (state.lastSwitch.autoFailoverCount || 0) + 1 : 0;
      if (isAutoFailover && nextAutoFailoverCount > MAX_AUTO_FAILOVER_COUNT) {
        throw new Error('连续自动切换失败已达上限，请手动切换或恢复原账号');
      }
      if (auto && !isAutoFailover && state.lastAutoSwitchAtMs && ts - state.lastAutoSwitchAtMs < AUTO_SWITCH_COOLDOWN_MS) {
        throw new Error('自动切换冷却中');
      }`],
    ['acct-switch-skip-backup', /(?:      if \(!restorePrevious && current\?\.unverified && !hasLivePendingSwitch\) \{\n        saveImportRecovery\(state, current, readActiveInfo\(\)\);\n      \} else |      )if \((?:!restorePrevious && )?current && current\.id !== target\.id && !hasLivePendingSwitch\) \{/,
      hit => `      const skipRecoveryBackup = Boolean(
        hadPendingSwitch ||
        forceOverridePending ||
        (state.lastSwitch && state.lastSwitch.outcome !== 'confirmed')
      );
${hit.replace('current.id !== target.id && !hasLivePendingSwitch', 'current.id !== target.id && !hasLivePendingSwitch && !skipRecoveryBackup')}`],
    ['acct-switch-last-switch', `      target.lastUsedAtMs = ts;
      // Keep state.activeId on the current account until the relaunched session confirms.
      if (!deferredRestore) state.activeId = target.id;
      state.pendingSwitch = buildPendingSwitch(target, ts, deferredRestore);`,
      `      target.lastUsedAtMs = ts;
      const nextPending = buildPendingSwitch(target, ts, deferredRestore);
      state.lastSwitch = buildLastSwitch(state, target, ts, nextPending?.switchId || '', {
        auto,
        autoFailoverCount: nextAutoFailoverCount
      });
      // Keep state.activeId on the current account until the relaunched session confirms.
      if (!deferredRestore) state.activeId = target.id;
      state.pendingSwitch = nextPending;`],
    ...(hasRtImport ? [
      ['acct-rt-pending-launched', `      const deferredRestore = restoresAfterExit(cap);
      if (deferredRestore && hasLiveDeferredSwitch(state, ts)) {
        throw new Error('正在切换账号，请稍候');
      }

      const incomingRefreshHash = hashRefreshTokenSecret(parsed.refreshToken);`,
        `      const deferredRestore = restoresAfterExit(cap);
      if (deferredRestore && hasLiveDeferredSwitch(state, ts)) {
        if (isPendingSwitchLaunched(state.pendingSwitch)) {
          state.pendingSwitch = null;
        } else {
          throw new Error('正在切换账号，请稍候');
        }
      }

      const incomingRefreshHash = hashRefreshTokenSecret(parsed.refreshToken);`]
    ] : [])
  ]);
}

function nativeHost(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  const hasAuthScreenRoute = text.includes('const AUTH_SCREEN_PATH_RE =');
  if (hasAuthScreenRoute && text.includes('forceOverridePending: request.forceOverridePending === true')) {
    return superseded('Native host already includes auth routes in AUTH_SCREEN_PATH_RE and forceOverridePending forwarding');
  }
  const edits = [];
  if (!hasAuthScreenRoute) {
    edits.push(['host-hub-path-auth', "const HUB_PATH_RE = /^\\/(?:c\\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations)(?:\\/|$)/;",
      `${marker}\nconst HUB_PATH_RE = /^\\/(?:c\\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}|powertools|customizations|automations|onboarding|login|signin|welcome)(?:\\/|$)/;`]);
  }
  edits.push(['host-switch-override', "          else if (request.method === 'accounts.switch') {\n            reply = await runSwitchExclusive(() => accounts.switchAccount(request.accountId, { auto: request.auto === true, triggerRelaunch: request.relaunch !== false }), { switchRequest: true });\n          }",
    `          ${hasAuthScreenRoute ? marker + '\n          ' : ''}else if (request.method === 'accounts.switch') {
            reply = await runSwitchExclusive(() => accounts.switchAccount(request.accountId, {
              auto: request.auto === true,
              triggerRelaunch: request.relaunch !== false,
              forceOverridePending: request.forceOverridePending === true
            }), { switchRequest: true });
          }`]);
  return edited(text, edits);
}

function nativeUi(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('auth-screen-switcher') && text.includes('forceOverridePending = false') && text.includes("typeof res.activeCredentialEmail === 'string'")) {
    return superseded('Native UI already mounts AuthScreenAccountBar, preserves activeCredentialEmail/lastSwitch, and forwards auto/forceOverridePending');
  }
  return edited(text, [
    ['ui-snapshot-auth-fields', '        lastAutoSwitchAtMs: res.lastAutoSwitchAtMs,',
      `        ...(typeof res.activeCredentialEmail === 'string' ? { activeCredentialEmail: res.activeCredentialEmail } : {}),
        ...(res.lastSwitch && typeof res.lastSwitch === 'object' ? { lastSwitch: res.lastSwitch } : {}),
        lastAutoSwitchAtMs: res.lastAutoSwitchAtMs,`],
    ...(text.includes('async function runAccountTransition(method, params) {') ? [[
      'ui-switch-override',
      /    async function switchAccount\(accountId, \{ restorePrevious = false \} = \{\}\)\{\r?\n      return runAccountTransition\(restorePrevious \? 'accounts\.restorePrevious' : 'accounts\.switch', \{ accountId, relaunch: true \}\);\r?\n    \}\r?\n    async function adoptSystemAccount\(expectedEmail\)\{\r?\n      return runAccountTransition\('accounts\.adoptActive', \{ expectedEmail, relaunch: true \}\);\r?\n    \}\r?\n    async function runAccountTransition\(method, params\) \{\r?\n      hideProxyBanner\(\);\r?\n      cancelAutoSwitch\(\);\r?\n      if \(switchingInProgress \|\| checkingSwitch\) throw new Error\(uiText\('正在切换账号，请稍候', 'An account switch is in progress'\)\);\r?\n      savePendingComposerDrafts\((\{ flushDisk: true \})?\);\r?\n      setSwitching\(true, \{ awaitingReply: true \}\);\r?\n      try \{\r?\n        const res=await request\(method,params\);/,
      (_m, draftArg = '') => `    ${marker}
    async function switchAccount(accountId, { auto = false, forceOverridePending = false, restorePrevious = false } = {}){
      return runAccountTransition(restorePrevious ? 'accounts.restorePrevious' : 'accounts.switch', {
        accountId,
        relaunch: true,
        ...(auto === true ? { auto: true } : {}),
        ...(forceOverridePending === true ? { forceOverridePending: true } : {})
      });
    }
    async function adoptSystemAccount(expectedEmail){
      return runAccountTransition('accounts.adoptActive', { expectedEmail, relaunch: true });
    }
    async function runAccountTransition(method, params) {
      hideProxyBanner();
      cancelAutoSwitch();
      const forceOverride = params?.forceOverridePending === true;
      if (switchingInProgress || (!forceOverride && checkingSwitch)) throw new Error(uiText('正在切换账号，请稍候', 'An account switch is in progress'));
      savePendingComposerDrafts(${draftArg});
      setSwitching(true, { awaitingReply: true });
      try {
        const res=await request(method,params);`
    ]] : [[
      'ui-switch-override',
      /    async function switchAccount\(accountId(?:, \{ restorePrevious = false \} = \{\})?\)\{\r?\n      hideProxyBanner\(\);\r?\n      cancelAutoSwitch\(\);\r?\n      if \(switchingInProgress \|\| checkingSwitch\) throw new Error\(uiText\('正在切换账号，请稍候', 'An account switch is in progress'\)\);\r?\n      savePendingComposerDrafts\((\{ flushDisk: true \})?\);\r?\n      setSwitching\(true, \{ awaitingReply: true \}\);\r?\n      try \{\r?\n        const res=await request\((?:restorePrevious \? 'accounts\.restorePrevious' : 'accounts\.switch'|'accounts\.switch'),\{accountId,relaunch:true\}\);/,
      (_m, draftArg = '') => `    ${marker}
    async function switchAccount(accountId, { auto = false, forceOverridePending = false, restorePrevious = false } = {}){
      hideProxyBanner();
      cancelAutoSwitch();
      const forceOverride = forceOverridePending === true;
      if (switchingInProgress || (!forceOverride && checkingSwitch)) throw new Error(uiText('正在切换账号，请稍候', 'An account switch is in progress'));
      savePendingComposerDrafts(${draftArg});
      setSwitching(true, { awaitingReply: true });
      try {
        const res=await request(restorePrevious ? 'accounts.restorePrevious' : 'accounts.switch',{accountId,relaunch:true,...(auto===true?{auto:true}:{}),...(forceOverride?{forceOverridePending:true}:{})});`
    ]]),
    ['ui-root-tag-auth', /        const mount = document\.createElement\(\['ext-aux-pane', 'composer-git'(, 'composer-ext-workers')?\]\.includes\(kind\) \? 'div' : 'span'\);/,
      (_m, extra = '') => `        const mount = document.createElement(['ext-aux-pane', 'composer-git'${extra}, 'auth-screen-switcher'].includes(kind) ? 'div' : 'span');`],
    ['ui-root-class-auth', "        mount.className = kind === 'outline' ? 'contents' :",
      "        mount.className = kind === 'outline' ? 'contents' : kind === 'auth-screen-switcher' ? 'pt-auth-root' :"],
    ['ui-mount-auth-bar', /      const settingsBtn = document\.querySelector\('\[data-testid="settings-button"\]'\);\r?\n      if \(settingsBtn\?\.parentElement && panels\?\.AccountSwitcher && switcherActive\) \{\r?\n        renderRoot\(settingsBtn, settingsBtn\.parentElement, settingsBtn, settingsBtn, (?:\(\)=>)?h\(panels\.AccountSwitcher\), 'account-switcher', 'mounted'\);\r?\n      \}/,
      match => `${match}
      const authScreenCandidate = Boolean(
        options.enabled
        && options.multiAccount
        && !settingsBtn
        && panels?.AuthScreenAccountBar
        && !String(adapter.capabilities?.()?.email || '').trim()
      );
      if (authScreenCandidate && !accountsState && !loadingAccounts) {
        void loadAccounts().catch(() => {});
      }
      const authScreenActive = Boolean(
        authScreenCandidate
        && document.body
        && (
          (Array.isArray(accountsState?.accounts) && accountsState.accounts.length > 0)
          || accountsState?.lastSwitch
          || accountsState?.activeCredentialEmail
        )
      );
      if (authScreenActive) {
        renderRoot('auth-screen-switcher', document.body, null, document.body, ()=>h(panels.AuthScreenAccountBar), 'auth-screen-switcher', 'mounted');
      } else {
        const staleAuthBar = roots.get('auth-screen-switcher');
        if (staleAuthBar) { staleAuthBar.root.unmount(); staleAuthBar.mount.remove(); roots.delete('auth-screen-switcher'); }
      }`],
    ...(text.includes('if (previousAccount && document.body)') ? [
      ['ui-suppress-dup-prev-recovery', '      if (previousAccount && document.body) {',
        '      if (previousAccount && !authScreenActive && document.body) {']
    ] : (text.includes('if ((previousAccount || recoveryMessage) && document.body)') ? [
      ['ui-suppress-dup-prev-recovery', '      if ((previousAccount || recoveryMessage) && document.body) {',
        '      if ((previousAccount || recoveryMessage) && !authScreenActive && document.body) {']
    ] : [])),
    ['ui-refresh-unmount-auth', '        if (options.multiAccount && !accountsState && !loadingAccounts) void loadAccounts().catch(() => {});',
      `        if (options.multiAccount && !accountsState && !loadingAccounts) void loadAccounts().catch(() => {});
        if (roots.has('auth-screen-switcher') && (String(adapter.capabilities?.()?.email || '').trim() || document.querySelector('[data-testid="settings-button"]'))) {
          mount();
        }`]
  ]);
}

function nativePanels(text) {
  if (text.includes(marker)) return { status: 'already-present' };
  if (text.includes('function AuthScreenAccountBar(') && text.includes('agy-auth-screen-recovery')) {
    return superseded('Native panels already define and export AuthScreenAccountBar');
  }
  const hasRtModal = text.includes('agy-add-account-tab-rt');
  return edited(text, [
    ['panels-css-auth-bar', '.pt-acct-warn-box{padding:10px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--warning) 45%,var(--border));background:color-mix(in srgb,var(--warning) 12%,transparent);font-size:12px;line-height:1.55;display:flex;align-items:flex-start;gap:8px}',
      `${marker}
      .pt-acct-warn-box{padding:10px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--warning) 45%,var(--border));background:color-mix(in srgb,var(--warning) 12%,transparent);font-size:12px;line-height:1.55;display:flex;align-items:flex-start;gap:8px}
      .pt-acct-modal-backdrop,.pt-acct-modal-backdrop *,[data-testid="agy-auth-screen-recovery"]{-webkit-app-region:no-drag;app-region:no-drag}
      .pt-auth-root{position:fixed;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:99980}
      .pt-auth-bar-dock{position:fixed;left:0;right:0;bottom:24px;z-index:99980;display:flex;flex-direction:column;align-items:center;gap:10px;padding:0 16px;pointer-events:none;box-sizing:border-box}
      .pt-auth-bar{position:relative;z-index:99980;width:max-content;max-width:calc(100vw - 32px);display:flex;flex-direction:column;gap:8px;padding:10px 14px;border-radius:12px;border:1px solid var(--border,rgba(255,255,255,.14));background:color-mix(in srgb,var(--card,#1e1e1e) 96%,var(--background,#121214));color:var(--foreground,#f4f4f5);box-shadow:0 12px 32px rgba(0,0,0,.28);box-sizing:border-box;pointer-events:auto;-webkit-app-region:no-drag;app-region:no-drag}
      .pt-auth-bar *,.pt-auth-popover *{-webkit-app-region:no-drag;app-region:no-drag}
      .pt-auth-bar-top{display:flex;align-items:center;gap:8px;font-size:12px;line-height:1.45;color:var(--foreground,#f4f4f5);min-width:0}
      .pt-auth-bar-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .pt-auth-popover{position:relative;z-index:99981;width:min(360px,calc(100vw - 32px));max-height:min(340px,calc(100vh - 140px));overflow-y:auto;overscroll-behavior:contain;padding:8px;border-radius:12px;border:1px solid var(--border,rgba(255,255,255,.14));background:color-mix(in srgb,var(--card,#1e1e1e) 98%,var(--background,#121214));color:var(--foreground,#f4f4f5);box-shadow:0 16px 40px rgba(0,0,0,.34);display:flex;flex-direction:column;gap:5px;box-sizing:border-box;pointer-events:auto;-webkit-app-region:no-drag;app-region:no-drag}
      .pt-auth-acct-item{display:flex;flex-direction:column;gap:5px;width:100%;text-align:left;padding:8px 10px;border-radius:9px;border:1px solid var(--border,rgba(255,255,255,.1));background:transparent;color:inherit;font:inherit;cursor:pointer;transition:background-color 120ms ease,border-color 120ms ease}
      .pt-auth-acct-item:hover:not(:disabled){background:color-mix(in srgb,var(--secondary,#2a2a2e) 78%,transparent);border-color:color-mix(in srgb,var(--primary,#3b82f6) 45%,var(--border,rgba(255,255,255,.14)))}
      .pt-auth-acct-item:disabled{opacity:.55;cursor:not-allowed}`],
    ...(hasRtModal ? [
      ['panels-add-modal-default-mode', `    function AddAccountModal({open,runningTurn,busy,error,isRemoteSsh=false,sshHost='',onSubmit,onImportRt,onClose}){
      const [mode,setMode]=R.useState('oauth');
      const [alias,setAlias]=R.useState('');
      const [rtInput,setRtInput]=R.useState('');
      const [rtEmail,setRtEmail]=R.useState('');`,
        `    function AddAccountModal({open,runningTurn,busy,error,isRemoteSsh=false,sshHost='',defaultMode='oauth',initialEmail='',onSubmit,onImportRt,onClose}){
      const resolvedDefaultMode=defaultMode==='rt'&&!isRemoteSsh?'rt':'oauth';
      const [mode,setMode]=R.useState(resolvedDefaultMode);
      const [alias,setAlias]=R.useState('');
      const [rtInput,setRtInput]=R.useState('');
      const [rtEmail,setRtEmail]=R.useState(()=>String(initialEmail||'').trim());`],
      ['panels-add-modal-prefill', "      R.useEffect(()=>{if(open){setMode('oauth');setAlias('');resetLoginUi();resetRtUi();}else{resetLoginUi();resetRtUi();}},[open]);",
        "      R.useEffect(()=>{if(open){setMode(resolvedDefaultMode);setAlias('');resetLoginUi();resetRtUi();const initMail=String(initialEmail||'').trim();if(initMail)setRtEmail(initMail);}else{resetLoginUi();resetRtUi();}},[open,resolvedDefaultMode,initialEmail]);"]
    ] : []),
    ['panels-auth-bar-component', '    function Quotas(){',
      `    function AuthScreenAccountBar(){
      useData();
      const opts=env.options();
      const H=helpers(),store=env.accounts?.(),lang=opts.language;
      const [listOpen,setListOpen]=R.useState(false),[addOpen,setAddOpen]=R.useState(false),[rtPrefillEmail,setRtPrefillEmail]=R.useState(''),[busy,setBusy]=R.useState(false),[busyTargetId,setBusyTargetId]=R.useState(''),[error,setError]=R.useState(''),[notice,setNotice]=R.useState('');
      if(!opts.enabled||!opts.multiAccount)return null;
      const accounts=Array.isArray(store?.accounts)?store.accounts:[];
      const lastSwitch=store?.lastSwitch&&typeof store.lastSwitch==='object'?store.lastSwitch:null;
      const pendingSwitch=store?.pendingSwitch&&typeof store.pendingSwitch==='object'?store.pendingSwitch:null;
      const activeCredEmail=typeof store?.activeCredentialEmail==='string'?store.activeCredentialEmail.trim().toLowerCase():'';
      if(!accounts.length&&!lastSwitch&&!activeCredEmail)return null;
      const normEmail=v=>String(v||'').trim().toLowerCase();
      const findByIdOrEmail=(id,email)=>{
        if(id){const byId=accounts.find(a=>a.id===id);if(byId)return byId;}
        const clean=normEmail(email);
        if(clean){const byMail=accounts.find(a=>normEmail(a.email)===clean);if(byMail)return byMail;}
        return null;
      };
      const attemptedAccount=
        findByIdOrEmail(lastSwitch?.targetId,lastSwitch?.targetEmail)
        || findByIdOrEmail(pendingSwitch?.targetId,pendingSwitch?.targetEmail)
        || (activeCredEmail?findByIdOrEmail('',activeCredEmail):null)
        || (store?.activeId?findByIdOrEmail(store.activeId,''):null);
      const attemptedEmail=normEmail(
        attemptedAccount?.email
        || lastSwitch?.targetEmail
        || pendingSwitch?.targetEmail
        || activeCredEmail
      );
      const isAttempted=acct=>Boolean(
        (attemptedAccount&&acct.id===attemptedAccount.id)
        ||(attemptedEmail&&normEmail(acct.email)===attemptedEmail)
      );
      const isValidRestore=acct=>Boolean(
        acct
        && acct.hasCredential!==false
        && !acct.disabled
        && !acct.quarantined
        && !isAttempted(acct)
      );
      let prevAccount=findByIdOrEmail(lastSwitch?.fromId,lastSwitch?.fromEmail);
      if(!isValidRestore(prevAccount)){
        prevAccount=accounts
          .filter(isValidRestore)
          .sort((a,b)=>(Number(b.lastUsedAtMs||b.syncedAtMs)||0)-(Number(a.lastUsedAtMs||a.syncedAtMs)||0))[0]||null;
      }
      const attemptedLabel=attemptedAccount
        ?(attemptedAccount.name&&normEmail(attemptedAccount.name)!==normEmail(attemptedAccount.email)
          ?\`\${displayAccountName(attemptedAccount)} (\${attemptedAccount.email})\`
          :attemptedAccount.email)
        :attemptedEmail;
      const isAutoSwitch=Boolean(lastSwitch?.auto===true);
      const statusText=attemptedLabel
        ?(isAutoSwitch
          ?text(\`自动切号目标 \${attemptedLabel} 登录已失效（已自动标记跳过）\`,\`Auto-switch target \${attemptedLabel} expired (automatically skipped)\`)
          :text(\`当前切入账号：\${attemptedLabel}（未登录或凭据已失效）\`,\`Switched to \${attemptedLabel} (signed out or credential expired)\`))
        :text(\`当前未登录（已保存 \${accounts.length} 个本地账号）\`,\`Signed out (\${accounts.length} saved local accounts)\`);
      const winMode=opts.accountQuotaWindow==='weekly'?'weekly':'5h';
      const now=Date.now();
      const doSwitchTo=async acct=>{
        if(!acct||busy)return;
        setBusy(true);setBusyTargetId(acct.id);setError('');setNotice('');
        try{
          const res=await env.switchAccount?.(acct.id,{forceOverridePending:true});
          setListOpen(false);
          if(res?.manualRestartRequired){
            setNotice(text('账号凭据已切换，请手动重启 Antigravity 生效。','Credentials switched. Please restart Antigravity manually to apply.'));
          }
        }catch(e){
          setError(e?.message||String(e));
        }finally{
          setBusy(false);setBusyTargetId('');
        }
      };
      const doAdd=async alias=>{
        if(busy)return;
        setBusy(true);setError('');setNotice('');
        try{
          const res=await env.startAddAccount?.(alias);
          setAddOpen(false);
          if(res?.manualRestartRequired){
            setNotice(text('新账号凭据已保存，请手动重启 Antigravity 以避免旧账号后台刷新导致自动回退。','New account credential saved. Please restart Antigravity manually to prevent reverting to the previous account.'));
          }
        }catch(e){
          setError(e?.message||String(e));
        }finally{
          setBusy(false);
        }
      };
      const doImportRt=async payload=>{
        if(busy)return;
        setBusy(true);setError('');setNotice('');
        try{
          const res=await env.importAccountRefreshToken?.(payload);
          setAddOpen(false);
          const msg=typeof buildRtImportNotice==='function'?buildRtImportNotice(res,payload?.email||''):'';
          if(msg)setNotice(msg);
        }catch(e){
          setError(e?.message||String(e));
        }finally{
          setBusy(false);
        }
      };
      const openRtModal=(prefillEmail='')=>{
        setListOpen(false);
        setError('');
        setRtPrefillEmail(String(prefillEmail||'').trim());
        setAddOpen(true);
      };
      const noDragStyle={WebkitAppRegion:'no-drag'};
      return h(R.Fragment,null,
        h('div',{className:'pt-auth-bar-dock'},
          listOpen&&accounts.length>0&&h('div',{
            className:'pt-auth-popover',
            style:noDragStyle,
            role:'dialog',
            'aria-label':text('已保存的本地账号','Saved local accounts'),
            'data-testid':'agy-auth-account-list'
          },
            ...accounts.map(acct=>{
              const attempted=isAttempted(acct);
              const needsCred=acct.hasCredential===false||acct.quarantined===true;
              const isDisabled=Boolean(acct.disabled);
              const summary=H?.summarizeAccountQuota?H.summarizeAccountQuota(acct,now,{isActive:false,syncedAtMs:acct.syncedAtMs}):{groups:[]};
              const name=displayAccountName(acct);
              return h('button',{
                key:acct.id,
                type:'button',
                disabled:busy||isDisabled,
                style:noDragStyle,
                className:'pt-auth-acct-item',
                'data-testid':\`agy-auth-account-item-\${acct.id}\`,
                onClick:()=>{
                  if(isDisabled||busy)return;
                  if(needsCred||attempted){openRtModal(acct.email||'');return;}
                  void doSwitchTo(acct);
                }
              },
                h('div',{className:'pt-row',style:{gap:8,flexWrap:'nowrap'}},
                  h('div',{style:{display:'flex',alignItems:'center',gap:8,minWidth:0,flex:1}},
                    h(AccountAvatar,{account:acct,size:'sm'}),
                    h('div',{style:{minWidth:0,flex:1}},
                      h('div',{style:{display:'flex',alignItems:'center',gap:5,minWidth:0}},
                        h('span',{className:'pt-label',style:{fontSize:13,fontWeight:'var(--agy-fw-medium,500)'}},name),
                        h(PlanMiniBadge,{tier:acct.tier}),
                        typeof LoginMethodBadge==='function'&&h(LoginMethodBadge,{account:acct}),
                        h(AliasTag,{alias:acct.alias})),
                      h('div',{className:'pt-label pt-muted',style:{fontSize:11}},acct.email))),
                  h('div',{style:{display:'flex',alignItems:'center',gap:4,flexShrink:0}},
                    attempted
                      ?h('span',{className:'pt-acct-pill','data-tone':'critical','data-testid':'agy-auth-account-expired-badge',style:{fontSize:10}},text('当前失效','Expired'))
                      :needsCred
                        ?h('span',{className:'pt-acct-pill','data-tone':'warning',style:{fontSize:10}},text('需重新登录','Re-login'))
                        :isDisabled
                          ?h('span',{className:'pt-acct-pill','data-tone':'critical',style:{fontSize:10}},text('已禁用','Disabled'))
                          :null)),
                summary.groups.length>0&&h('div',{className:'pt-acct-mini-grid'},...summary.groups.map(g=>{
                  const b=g.buckets.find(item=>item.window===winMode)||g.buckets[0],pct=b?.effectiveFraction==null?null:Math.round(b.effectiveFraction*100);
                  const winTag=b?.window==='weekly'?text('周','7d'):'5h';
                  const hint=groupQuotaHint(g,b,winMode);
                  return h('div',{key:g.key,className:'pt-acct-mini-group','data-pt-tip':hint.tip},
                    h('div',{className:'pt-acct-mini-head'},
                      h('span',{className:'pt-acct-mini-name'},h('span',null,compactGroupName(g)),h('span',{className:'pt-acct-win-tag'},winTag)),
                      h('span',{className:'tabular-nums',style:{flexShrink:0,color:hint.displayTone==='critical'?'var(--error,#ef4444)':hint.displayTone==='warning'?'var(--warning,#f59e0b)':'var(--foreground,#f4f4f5)'}},pct==null?'-':\`\${b?.isReset?'≈':''}\${pct}%\`)),
                    h('span',{className:'pt-acct-mini-bar'},h('span',{className:'pt-acct-mini-fill',style:{width:\`\${pct??0}%\`,background:bucketToneColor(hint.displayTone)}})));
                })));
            })),
          h('div',{
            className:'pt-auth-bar',
            style:noDragStyle,
            role:'region',
            'aria-label':text('账号恢复与切换','Account recovery'),
            'data-testid':'agy-auth-screen-recovery'
          },
            h('div',{className:'pt-auth-bar-top','data-testid':'agy-auth-status-line'},
              icon(attemptedLabel?'warning':'info',15,{style:{flexShrink:0,color:attemptedLabel?'var(--warning,#f59e0b)':'var(--primary,#3b82f6)'}}),
              h('span',null,statusText)),
            notice&&h('div',{className:'pt-acct-warn-box',role:'status','data-testid':'agy-auth-notice',style:{padding:'6px 10px',fontSize:11}},
              icon('info',14,{style:{flexShrink:0,marginTop:1,color:'var(--primary,#3b82f6)'}}),
              h('span',null,notice)),
            error&&h('div',{role:'alert',className:'text-error','data-testid':'agy-auth-error',style:{fontSize:11,lineHeight:1.4}},error),
            h('div',{className:'pt-auth-bar-actions'},
              prevAccount&&h(Uy,{
                variant:'primary',
                size:'sm',
                type:'button',
                disabled:busy,
                style:noDragStyle,
                'data-testid':'agy-auth-restore-prev-btn',
                onClick:()=>{void doSwitchTo(prevAccount);}
              },icon('compare_arrows',14),h('span',null,busy&&busyTargetId===prevAccount.id
                ?text('正在切回…','Restoring…')
                :text(\`还原切回 \${displayAccountName(prevAccount)}\`,\`Restore \${displayAccountName(prevAccount)}\`))),
              accounts.length>0&&h(Uy,{
                variant:'secondary',
                size:'sm',
                type:'button',
                disabled:busy,
                style:noDragStyle,
                'aria-expanded':listOpen,
                'data-testid':'agy-auth-pick-account-btn',
                onClick:()=>{setError('');setListOpen(v=>!v);}
              },icon('group',14),h('span',null,text('切换其他账号','Switch account'))),
              h(Uy,{
                variant:'secondary',
                size:'sm',
                type:'button',
                disabled:busy,
                style:noDragStyle,
                'data-testid':'agy-auth-open-rt-btn',
                onClick:()=>openRtModal(attemptedAccount?.email||attemptedEmail||'')
              },icon('key',14),h('span',null,text('RT 凭据导入','Import RT credentials')))))),
        h(AddAccountModal,{
          open:addOpen,
          runningTurn:false,
          busy,
          error,
          isRemoteSsh:false,
          defaultMode:'rt',
          initialEmail:rtPrefillEmail,
          onSubmit:alias=>{void doAdd(alias);},
          onImportRt:payload=>{void doImportRt(payload);},
          onClose:()=>{setAddOpen(false);setError('');}
        }));
    }
    function Quotas(){`],
    ['panels-export-auth-bar', /return\{Page,Overview,EventTable,Sidebar,AccountSwitcher,(PreviousAccountRecovery,)?QuickPopover,/,
      (_m, prev) => `return{Page,Overview,EventTable,Sidebar,AccountSwitcher,${prev || ''}AuthScreenAccountBar,QuickPopover,`]
  ]);
}

function patchLocale(lang) {
  const entries = LOCALE_TRANSLATIONS[lang];
  return text => {
    if (text.includes(marker)) return { status: 'already-present' };
    if (text.includes('"Account recovery"') && text.includes('"Saved local accounts"') && text.includes('"Pause auto-switch"')) {
      return superseded(`Native locale ${lang} already includes AuthScreenAccountBar strings`);
    }
    return edited(text, [
      [`locale-${lang}-authbar`, /((?:uiEntries|"uiEntries")\s*:\s*\{)(\r?\n)/, (_m, head, nl) => {
        const lines = Object.entries(entries).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
        return `${head}${nl}    ${marker}${nl}${lines.join(nl)}${nl}`;
      }]
    ]);
  };
}

export function apply(dir) {
  const sshPath = join(dir, 'lib/ssh-account.mjs');
  const sshExportsJwt = existsSync(sshPath) && readFileSync(sshPath, 'utf8').includes('export function extractJwtEmail(');
  const targets = [
    ['lib/credential-vault.mjs', credentialVault],
    ['lib/ssh-account.mjs', sshAccount],
    ['lib/accounts.mjs', text => accounts(text, { sshExportsJwt })],
    ['lib/native-host.mjs', nativeHost],
    ['lib/native-ui.js', nativeUi],
    ['lib/native-panels.js', nativePanels]
  ];
  for (const lang of Object.keys(LOCALE_TRANSLATIONS)) {
    const rel = `lib/locales/${lang}.mjs`;
    if (existsSync(join(dir, rel))) targets.push([rel, patchLocale(lang)]);
  }
  return applyModule(dir, targets);
}
