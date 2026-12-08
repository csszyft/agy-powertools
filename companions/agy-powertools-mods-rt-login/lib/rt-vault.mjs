import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { atomicWriteJson, normalizeEmail } from './config.mjs';

const AICODE_OAUTH_SCOPE = 'https://www.googleapis.com/auth/aicode';
const PLACEHOLDER_AT_PREFIX = 'ya29.a0expired_placeholder_token_for_rt_refresh_';
const EXPIRED_PLACEHOLDER_ISO = '2020-01-01T00:00:00Z';
const GO_KEYRING_B64_PREFIX = 'go-keyring-base64:';
const BASE64_BODY_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const ACTIVE_TARGET = 'gemini:antigravity';
const ACTIVE_SERVICE = 'gemini';
const ACTIVE_USERNAME = 'antigravity';
const VAULT_SERVICE = 'agy-powertools-account';
const AVATAR_DATA_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/;

function shortHashUpper(buffer) {
  return createHash('sha256').update(buffer).digest('hex').slice(0, 12).toUpperCase();
}

function hashRefreshLower(secret) {
  const clean = typeof secret === 'string' ? secret.trim() : '';
  if (!clean) return '';
  const buf = Buffer.from(clean, 'utf8');
  try {
    return createHash('sha256').update(buf).digest('hex').slice(0, 12).toLowerCase();
  } finally {
    buf.fill(0);
  }
}

function decodeBase64Text(encoded) {
  const raw = String(encoded || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw) || raw.length % 4 === 1) return '';
  const unpadded = raw.replace(/=+$/, '');
  if (unpadded.length % 4 === 1) return '';
  const compact = unpadded + '='.repeat((4 - (unpadded.length % 4)) % 4);
  if (!BASE64_BODY_RE.test(compact)) return '';
  const buf = Buffer.from(compact, 'base64');
  try {
    return buf.length ? buf.toString('utf8') : '';
  } finally {
    buf.fill(0);
  }
}

function extractJwtEmail(idToken) {
  if (typeof idToken !== 'string' || !idToken.includes('.')) return '';
  const parts = idToken.trim().split('.');
  if (parts.length < 2) return '';
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return normalizeEmail(payload?.email);
  } catch {
    return '';
  }
}

function normalizeScopeList(raw) {
  if (Array.isArray(raw)) {
    const cleaned = [...new Set(raw.map(s => String(s || '').trim()).filter(Boolean))];
    return cleaned.length ? cleaned : null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const cleaned = [...new Set(raw.trim().split(/[\s,]+/).map(s => s.trim()).filter(Boolean))];
    return cleaned.length ? cleaned : null;
  }
  return null;
}

export function evaluateMissingAiCodeScope(grantedScopes) {
  if (!Array.isArray(grantedScopes) || grantedScopes.length === 0) return null;
  const cleaned = grantedScopes.map(s => String(s || '').trim()).filter(Boolean);
  if (!cleaned.length) return null;
  return !cleaned.some(s => s === AICODE_OAUTH_SCOPE || /(?:^|\/)aicode$/i.test(s));
}

function validateBareRefreshToken(value) {
  const clean = typeof value === 'string' ? value.trim() : '';
  return Boolean(clean && clean.length >= 10 && clean.length <= 4096 && !/[@\s\x00-\x1f\x7f]/.test(clean));
}

function sanitizeShortText(raw, maxLen = 40) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeTagsList(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    list = raw.split(/[,，]+/);
  }
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = sanitizeShortText(String(item ?? ''), 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

function inferTierFromTagsOrField(rawTier, tags = []) {
  if (rawTier && typeof rawTier === 'object' && !Array.isArray(rawTier)) {
    const id = sanitizeShortText(String(rawTier.id || ''), 120);
    const name = sanitizeShortText(String(rawTier.name || ''), 120);
    if (id || name) {
      const out = { id, name };
      if (rawTier.multiplier === 5 || rawTier.multiplier === 20) out.multiplier = rawTier.multiplier;
      return out;
    }
  }
  const tokens = [
    ...(typeof rawTier === 'string' ? [rawTier] : []),
    ...(Array.isArray(tags) ? tags : [])
  ].map(s => String(s || '').trim().toLowerCase()).filter(Boolean);
  if (!tokens.length) return null;
  const hasToken = re => tokens.some(t => re.test(t));
  const hasUltra = hasToken(/^(?:google[\s_-]*ai[\s_-]*)?ultra(?:[\s_-]*(?:5x|20x|tier|plan))?$|^g1-ultra-tier$/i);
  if (hasToken(/^(?:google[\s_-]*ai[\s_-]*)?ultra[\s_-]*20x$/i) || (hasUltra && hasToken(/^20x$/i))) {
    return { id: 'g1-ultra-tier', name: 'Google AI Ultra', multiplier: 20 };
  }
  if (hasToken(/^(?:google[\s_-]*ai[\s_-]*)?ultra[\s_-]*5x$/i) || (hasUltra && hasToken(/^5x$/i))) {
    return { id: 'g1-ultra-tier', name: 'Google AI Ultra', multiplier: 5 };
  }
  if (hasUltra) {
    return { id: 'g1-ultra-tier', name: 'Google AI Ultra' };
  }
  if (hasToken(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?pro(?:[\s_-]*(?:tier|plan))?$|^g1-pro-tier$/i)) {
    return { id: 'g1-pro-tier', name: 'Google AI Pro' };
  }
  if (hasToken(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?plus(?:[\s_-]*(?:tier|plan))?$|^g1-plus-tier$/i)) {
    return { id: 'g1-plus-tier', name: 'Google AI Plus' };
  }
  if (hasToken(/^(?:(?:google[\s_-]*)?ai[\s_-]*)?free(?:[\s_-]*(?:tier|plan))?$|^free-tier$/i)) {
    return { id: 'free-tier', name: 'Free' };
  }
  return null;
}

function unwrapCredentialText(rawInput) {
  let text = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!text) return '';
  const fenceMatch = text.match(/^```(?:json|jsonc|jsonl|txt|text)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch?.[1]) {
    text = fenceMatch[1].trim();
  }
  if (!text.startsWith('{') && !text.startsWith('[') && (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  )) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

function tryParseLenientJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    if (text.startsWith('{') || text.startsWith('[')) {
      const cleaned = text.replace(/,\s*([}\]])/g, '$1');
      try {
        return { ok: true, value: JSON.parse(cleaned) };
      } catch {}
    }
    return { ok: false, value: null };
  }
}

function parseCredentialObject(parsed, _depth = 0) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('凭据 JSON 项必须为对象格式');
  }

  let nested = null;
  if (typeof parsed.envelope === 'string' && parsed.envelope.trim()) {
    try { nested = parseRefreshTokenInput(parsed.envelope, _depth + 1); } catch {}
  } else if (parsed.envelope && typeof parsed.envelope === 'object' && !Array.isArray(parsed.envelope)) {
    try { nested = parseCredentialObject(parsed.envelope, _depth + 1); } catch {}
  }
  let innerWsl = null;
  if (typeof parsed.token === 'string' && parsed.token.trim()) {
    const decodedToken = decodeBase64Text(parsed.token);
    if (decodedToken && (decodedToken.trim().startsWith('{') || decodedToken.trim().startsWith('['))) {
      try { innerWsl = parseRefreshTokenInput(decodedToken, _depth + 1); } catch {}
    }
  }

  const tokenObj = parsed.token && typeof parsed.token === 'object' && !Array.isArray(parsed.token) ? parsed.token : null;
  const credsObj = parsed.credentials && typeof parsed.credentials === 'object' && !Array.isArray(parsed.credentials) ? parsed.credentials : null;
  const credsTokenObj = credsObj?.token && typeof credsObj.token === 'object' && !Array.isArray(credsObj.token) ? credsObj.token : null;
  const acctObj = parsed.account && typeof parsed.account === 'object' && !Array.isArray(parsed.account) ? parsed.account : null;

  const pickStr = (...vals) => {
    for (const v of vals) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };

  const refreshToken = pickStr(
    tokenObj?.refresh_token,
    tokenObj?.refreshToken,
    parsed.refresh_token,
    parsed.refreshToken,
    parsed.rt,
    parsed.refresh,
    credsTokenObj?.refresh_token,
    credsTokenObj?.refreshToken,
    credsObj?.refresh_token,
    credsObj?.refreshToken,
    innerWsl?.refreshToken,
    nested?.refreshToken
  );
  if (!validateBareRefreshToken(refreshToken)) {
    throw new Error('凭据 JSON 中未找到有效的 refresh_token 字段');
  }

  const accessToken = pickStr(
    tokenObj?.access_token,
    tokenObj?.accessToken,
    parsed.access_token,
    parsed.accessToken,
    credsTokenObj?.access_token,
    credsObj?.access_token,
    innerWsl?.accessToken,
    nested?.accessToken
  );
  const rawExpiry = pickStr(
    tokenObj?.expiry,
    parsed.expiry,
    credsTokenObj?.expiry,
    credsObj?.expiry,
    innerWsl?.expiry,
    nested?.expiry
  );
  const expiryMs = rawExpiry ? Date.parse(rawExpiry) : NaN;
  const expiry = Number.isFinite(expiryMs) ? new Date(expiryMs).toISOString() : '';

  const rawEmail = pickStr(
    parsed.id_token_email,
    parsed.email,
    parsed.user_email,
    parsed.mail,
    acctObj?.email,
    credsObj?.id_token_email,
    credsObj?.email,
    tokenObj?.id_token_email,
    tokenObj?.email,
    innerWsl?.email,
    nested?.email
  );
  const email = normalizeEmail(rawEmail)
    || extractJwtEmail(parsed.id_token)
    || extractJwtEmail(tokenObj?.id_token)
    || extractJwtEmail(credsObj?.id_token)
    || extractJwtEmail(credsTokenObj?.id_token)
    || '';
  const alias = sanitizeShortText(pickStr(acctObj?.alias, parsed.alias, innerWsl?.alias, nested?.alias), 40);
  const note = sanitizeShortText(pickStr(acctObj?.note, parsed.note, parsed.remark, parsed.comment, innerWsl?.note, nested?.note), 80);
  const name = sanitizeShortText(pickStr(acctObj?.name, parsed.name, innerWsl?.name, nested?.name), 80);
  const tags = sanitizeTagsList(parsed.tags ?? acctObj?.tags ?? parsed.tag ?? innerWsl?.tags ?? nested?.tags);
  const inferredTier = inferTierFromTagsOrField(parsed.tier ?? acctObj?.tier ?? parsed.plan ?? acctObj?.plan, tags)
    || innerWsl?.inferredTier
    || nested?.inferredTier
    || null;

  const grantedScopes =
    normalizeScopeList(parsed.grantedScopes)
    || normalizeScopeList(parsed.granted_scopes)
    || normalizeScopeList(parsed.scopes)
    || normalizeScopeList(parsed.scope)
    || normalizeScopeList(tokenObj?.grantedScopes)
    || normalizeScopeList(tokenObj?.scopes)
    || normalizeScopeList(tokenObj?.scope)
    || normalizeScopeList(credsObj?.grantedScopes)
    || normalizeScopeList(credsObj?.scopes)
    || normalizeScopeList(credsObj?.scope)
    || innerWsl?.grantedScopes
    || nested?.grantedScopes
    || null;

  return { refreshToken, accessToken, expiry, email, alias, note, name, tags, inferredTier, grantedScopes };
}

export function parseRefreshTokenBatch(rawInput, _depth = 0) {
  if (typeof rawInput !== 'string' || !rawInput.trim()) {
    throw new Error('请输入 Refresh Token 或凭据 JSON');
  }
  if (_depth > 3) {
    throw new Error('凭据嵌套层数过多，请提供标准凭据 JSON 或 Refresh Token');
  }
  const text = unwrapCredentialText(rawInput);
  if (!text) {
    throw new Error('请输入 Refresh Token 或凭据 JSON');
  }
  if (/^go-keyring-base64:/i.test(text)) {
    const decoded = decodeBase64Text(text.slice(GO_KEYRING_B64_PREFIX.length));
    if (!decoded) throw new Error('凭据 Base64 格式无效，请检查粘贴内容');
    return parseRefreshTokenBatch(decoded, _depth + 1);
  }

  if (text.startsWith('[')) {
    const parsedArr = tryParseLenientJson(text);
    if (!parsedArr.ok || !Array.isArray(parsedArr.value)) {
      throw new Error('凭据 JSON 数组语法无效，请检查粘贴内容是否完整');
    }
    if (parsedArr.value.length === 0) {
      throw new Error('凭据 JSON 数组为空，请提供至少一条包含 refresh_token 的记录');
    }
    const items = [];
    for (let i = 0; i < parsedArr.value.length; i += 1) {
      const entry = parsedArr.value[i];
      if (typeof entry === 'string' && entry.trim()) {
        items.push(...parseRefreshTokenBatch(entry, _depth + 1));
      } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        try {
          items.push(parseCredentialObject(entry, _depth + 1));
        } catch (err) {
          throw new Error(`凭据数组第 ${i + 1} 项无效：${err?.message || '缺少有效 refresh_token'}`);
        }
      } else {
        throw new Error(`凭据数组第 ${i + 1} 项必须为凭据对象`);
      }
    }
    return items;
  }

  if (text.startsWith('{')) {
    const parsedObj = tryParseLenientJson(text);
    if (parsedObj.ok && parsedObj.value && typeof parsedObj.value === 'object' && !Array.isArray(parsedObj.value)) {
      const obj = parsedObj.value;
      let directParsed = null;
      try { directParsed = parseCredentialObject(obj, _depth); } catch {}
      if (directParsed) return [directParsed];
      const listField = [obj.accounts, obj.items, obj.list, obj.data, obj.credentials].find(v => Array.isArray(v) && v.length > 0);
      if (listField) {
        return parseRefreshTokenBatch(JSON.stringify(listField), _depth + 1);
      }
      return [parseCredentialObject(obj, _depth)];
    }
    // 支持多行 JSONL 或逗号分隔的多个 JSON 对象片段
    const wrappedAsArray = tryParseLenientJson(`[${text.replace(/}\s*\r?\n\s*{/g, '},{')}]`);
    if (wrappedAsArray.ok && Array.isArray(wrappedAsArray.value) && wrappedAsArray.value.length > 0) {
      return parseRefreshTokenBatch(JSON.stringify(wrappedAsArray.value), _depth + 1);
    }
    throw new Error('凭据 JSON 语法无效，请检查粘贴内容是否完整');
  }

  if (validateBareRefreshToken(text)) {
    return [{
      refreshToken: text,
      accessToken: '',
      expiry: '',
      email: '',
      alias: '',
      note: '',
      name: '',
      tags: [],
      inferredTier: null,
      grantedScopes: null
    }];
  }

  // 自由文本提取回退：先拆分多连字符分隔符（如 ----），再剥离邮箱，最后提取 1//... Token
  const extractTokensAfterEmailStrip = src => {
    const preSplit = src.replace(/-{2,}|[|,;\t]+/g, ' ');
    const emails = [...new Set([...preSplit.matchAll(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g)].map(m => normalizeEmail(m[1])).filter(Boolean))];
    const stripped = preSplit
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ')
      .replace(/:/g, ' ');
    const rts = [...stripped.matchAll(/(1\/\/[A-Za-z0-9_-]{20,4000})/g)]
      .map(m => m[1].replace(/-+$/, ''))
      .filter(validateBareRefreshToken);
    return { emails, rts };
  };

  const nonEmptyLines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (nonEmptyLines.length > 1) {
    const lineItems = [];
    let allLinesMatched = true;
    for (const line of nonEmptyLines) {
      const { emails, rts } = extractTokensAfterEmailStrip(line);
      if (rts.length === 1 && emails.length === 1) {
        lineItems.push({
          refreshToken: rts[0],
          accessToken: '',
          expiry: '',
          email: emails[0],
          alias: '',
          note: '',
          name: '',
          tags: [],
          inferredTier: null,
          grantedScopes: null
        });
      } else {
        allLinesMatched = false;
        break;
      }
    }
    if (allLinesMatched && lineItems.length > 0) {
      return lineItems;
    }
  }

  const { emails: uniqueEmails, rts: rtMatches } = extractTokensAfterEmailStrip(text);
  if (rtMatches.length === 1 && uniqueEmails.length <= 1) {
    return [{
      refreshToken: rtMatches[0],
      accessToken: '',
      expiry: '',
      email: uniqueEmails[0] || '',
      alias: '',
      note: '',
      name: '',
      tags: [],
      inferredTier: null,
      grantedScopes: null
    }];
  }

  throw new Error('Refresh Token 格式无效（请粘贴 1//... 裸 Token、凭据 JSON 对象或 [...] 凭据数组）');
}

export function parseRefreshTokenInput(rawInput, _depth = 0) {
  const items = parseRefreshTokenBatch(rawInput, _depth);
  return items[0];
}

function extractEnvelopeMeta(bufOrText, depth = 0) {
  if (!bufOrText || depth > 2) return { email: '', refreshHash: '', isGoKeyringB64: false };
  try {
    const text = (Buffer.isBuffer(bufOrText) ? bufOrText.toString('utf8') : String(bufOrText)).trim();
    if (text.startsWith(GO_KEYRING_B64_PREFIX)) {
      const decoded = decodeBase64Text(text.slice(GO_KEYRING_B64_PREFIX.length));
      if (!decoded) return { email: '', refreshHash: '', isGoKeyringB64: true };
      const inner = extractEnvelopeMeta(decoded, depth + 1);
      return { ...inner, isGoKeyringB64: true };
    }
    if (!text.startsWith('{')) return { email: '', refreshHash: '', isGoKeyringB64: false };
    const parsed = JSON.parse(text);
    const email = normalizeEmail(parsed?.id_token_email) || extractJwtEmail(parsed?.id_token) || extractJwtEmail(parsed?.token?.id_token) || '';
    const rt = (parsed?.token && typeof parsed.token === 'object' ? parsed.token.refresh_token : '') || (typeof parsed?.refresh_token === 'string' ? parsed.refresh_token : '');
    return { email, refreshHash: hashRefreshLower(rt), isGoKeyringB64: false };
  } catch {
    return { email: '', refreshHash: '', isGoKeyringB64: false };
  }
}

// Windows Advapi32 凭据管理器静默读写脚本（CREATE_NO_WINDOW 无黑框）
const WIN32_CRED_PS = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PtModWinCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags;
    public uint Type;
    public string TargetName;
    public string Comment;
    public long LastWritten;
    public uint CredentialBlobSize;
    public IntPtr CredentialBlob;
    public uint Persist;
    public uint AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool CredReadW(string target, uint type, int reservedFlag, out IntPtr credentialPtr);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool CredWriteW([In] ref CREDENTIAL userCredential, uint flags);
  [DllImport("advapi32.dll")]
  public static extern void CredFree(IntPtr cred);
}
"@
$op = $env:PTMOD_CRED_OP
$target = $env:PTMOD_CRED_TARGET
if ($op -eq 'read') {
  $ptr = [IntPtr]::Zero
  if ([PtModWinCred]::CredReadW($target, 1, 0, [ref]$ptr)) {
    [byte[]]$bytes = $null
    try {
      $c = [Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [Type][PtModWinCred+CREDENTIAL])
      $size = [int]$c.CredentialBlobSize
      $bytes = New-Object byte[] $size
      if ($size -gt 0 -and $c.CredentialBlob -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $bytes, 0, $size)
      }
      Write-Output ('{"ok":true,"exists":true,"data":"' + [Convert]::ToBase64String($bytes) + '"}')
    } finally {
      if ($bytes -ne $null) { [Array]::Clear($bytes, 0, $bytes.Length) }
      [PtModWinCred]::CredFree($ptr)
    }
  } else {
    $err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    if ($err -eq 1168) { Write-Output '{"ok":true,"exists":false,"data":""}' }
    else { Write-Output ('{"ok":false,"error":"read failed: ' + $err + '"}'); exit 1 }
  }
} elseif ($op -eq 'write') {
  $b64 = [Console]::In.ReadToEnd().Trim()
  [byte[]]$bytes = $null
  $blob = [IntPtr]::Zero
  try {
    $bytes = [Convert]::FromBase64String($b64)
    $size = $bytes.Length
    if ($size -gt 0) {
      $blob = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
      [Runtime.InteropServices.Marshal]::Copy($bytes, 0, $blob, $size)
    }
    $cred = New-Object PtModWinCred+CREDENTIAL
    $cred.Flags = 0
    $cred.Type = 1
    $cred.TargetName = $target
    $cred.Comment = 'Agy Powertools account backup'
    $cred.CredentialBlobSize = [uint32]$size
    $cred.CredentialBlob = $blob
    $cred.Persist = 2
    $cred.AttributeCount = 0
    $cred.Attributes = [IntPtr]::Zero
    $cred.TargetAlias = $null
    $cred.UserName = 'antigravity'
    if (-not [PtModWinCred]::CredWriteW([ref]$cred, 0)) {
      $err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
      Write-Output ('{"ok":false,"error":"write failed: ' + $err + '"}')
      exit 1
    }
    Write-Output '{"ok":true}'
  } finally {
    if ($bytes -ne $null) { [Array]::Clear($bytes, 0, $bytes.Length) }
    if ($blob -ne $null -and $blob -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::FreeHGlobal($blob) }
  }
} elseif ($op -eq 'write-saved') {
  $rawJson = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
  $useB64 = $false
  $aptr = [IntPtr]::Zero
  if ([PtModWinCred]::CredReadW('gemini:antigravity', 1, 0, [ref]$aptr)) {
    [byte[]]$ab = $null
    try {
      $ac = [Runtime.InteropServices.Marshal]::PtrToStructure($aptr, [Type][PtModWinCred+CREDENTIAL])
      $asize = [int]$ac.CredentialBlobSize
      if ($asize -gt 0 -and $ac.CredentialBlob -ne [IntPtr]::Zero) {
        $ab = New-Object byte[] $asize
        [Runtime.InteropServices.Marshal]::Copy($ac.CredentialBlob, $ab, 0, $asize)
        $atext = [Text.Encoding]::UTF8.GetString($ab).Trim()
        if ($atext.StartsWith('go-keyring-base64:')) { $useB64 = $true }
      }
    } finally {
      if ($ab -ne $null) { [Array]::Clear($ab, 0, $ab.Length) }
      [PtModWinCred]::CredFree($aptr)
    }
  }
  $encoded = if ($useB64) { 'go-keyring-base64:' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($rawJson)) } else { $rawJson }
  [byte[]]$wbytes = [Text.Encoding]::UTF8.GetBytes($encoded)
  $blob = [IntPtr]::Zero
  $vptr = [IntPtr]::Zero
  [byte[]]$vbytes = $null
  try {
    $size = $wbytes.Length
    if ($size -gt 0) {
      $blob = [Runtime.InteropServices.Marshal]::AllocHGlobal($size)
      [Runtime.InteropServices.Marshal]::Copy($wbytes, 0, $blob, $size)
    }
    $cred = New-Object PtModWinCred+CREDENTIAL
    $cred.Flags = 0
    $cred.Type = 1
    $cred.TargetName = $target
    $cred.Comment = 'Agy Powertools account backup'
    $cred.CredentialBlobSize = [uint32]$size
    $cred.CredentialBlob = $blob
    $cred.Persist = 2
    $cred.AttributeCount = 0
    $cred.Attributes = [IntPtr]::Zero
    $cred.TargetAlias = $null
    $cred.UserName = 'antigravity'
    if (-not [PtModWinCred]::CredWriteW([ref]$cred, 0)) {
      $err = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
      Write-Output ('{"ok":false,"error":"write failed: ' + $err + '"}')
      exit 1
    }
    if (-not [PtModWinCred]::CredReadW($target, 1, 0, [ref]$vptr)) {
      Write-Output '{"ok":false,"error":"readback failed"}'
      exit 1
    }
    $vc = [Runtime.InteropServices.Marshal]::PtrToStructure($vptr, [Type][PtModWinCred+CREDENTIAL])
    $vsize = [int]$vc.CredentialBlobSize
    $vbytes = New-Object byte[] $vsize
    if ($vsize -gt 0 -and $vc.CredentialBlob -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::Copy($vc.CredentialBlob, $vbytes, 0, $vsize)
    }
    Write-Output ('{"ok":true,"data":"' + [Convert]::ToBase64String($vbytes) + '"}')
  } finally {
    if ($wbytes -ne $null) { [Array]::Clear($wbytes, 0, $wbytes.Length) }
    if ($vbytes -ne $null) { [Array]::Clear($vbytes, 0, $vbytes.Length) }
    if ($blob -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::FreeHGlobal($blob) }
    if ($vptr -ne [IntPtr]::Zero) { [PtModWinCred]::CredFree($vptr) }
  }
}
`;

export function readVaultTarget(target, platform = process.platform) {
  if (platform === 'win32') {
    const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN32_CRED_PS], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      env: { ...process.env, PTMOD_CRED_OP: 'read', PTMOD_CRED_TARGET: target }
    });
    if (res.error || res.status !== 0) return { ok: false, exists: false, error: res.stderr || '读取 Windows 凭据管理器失败' };
    try {
      const parsed = JSON.parse((res.stdout || '').trim());
      if (!parsed.ok || !parsed.exists || !parsed.data) return { ok: Boolean(parsed.ok), exists: false };
      const buf = Buffer.from(parsed.data, 'base64');
      try {
        const meta = extractEnvelopeMeta(buf);
        return { ok: true, exists: true, hash: shortHashUpper(buf), ...meta };
      } finally {
        buf.fill(0);
      }
    } catch {
      return { ok: false, exists: false, error: '解析凭据响应失败' };
    }
  }
  const service = target === ACTIVE_TARGET ? ACTIVE_SERVICE : VAULT_SERVICE;
  const account = target === ACTIVE_TARGET ? ACTIVE_USERNAME : target.replace(/^agy-powertools:account:/, '');
  if (platform === 'darwin') {
    const res = spawnSync('security', ['find-generic-password', '-s', service, '-a', account, '-w'], { encoding: 'utf8', timeout: 8000 });
    if (res.status !== 0) return { ok: true, exists: false };
    const buf = Buffer.from((res.stdout || '').replace(/\r?\n$/, ''), 'utf8');
    const meta = extractEnvelopeMeta(buf);
    return { ok: true, exists: true, hash: shortHashUpper(buf), ...meta };
  }
  const res = spawnSync('secret-tool', ['lookup', 'service', service, 'username', account], { encoding: 'utf8', timeout: 8000 });
  if (res.status !== 0 || !res.stdout) return { ok: true, exists: false };
  const buf = Buffer.from(res.stdout, 'utf8');
  const meta = extractEnvelopeMeta(buf);
  return { ok: true, exists: true, hash: shortHashUpper(buf), ...meta };
}

export function writeVaultTarget(target, envelopeJsonText, platform = process.platform) {
  if (platform === 'win32') {
    const rawBuf = Buffer.from(envelopeJsonText, 'utf8');
    let res;
    try {
      res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN32_CRED_PS], {
        input: rawBuf.toString('base64'),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
        env: { ...process.env, PTMOD_CRED_OP: 'write-saved', PTMOD_CRED_TARGET: target }
      });
    } finally {
      rawBuf.fill(0);
    }
    if (res.error || res.status !== 0) {
      return { ok: false, error: (res.stderr || res.stdout || '').trim() || '写入 Windows 凭据管理器失败' };
    }
    try {
      const parsed = JSON.parse((res.stdout || '').trim());
      if (!parsed.ok || !parsed.data) return { ok: false, error: parsed.error || '凭据回读校验失败' };
      const vbuf = Buffer.from(parsed.data, 'base64');
      try {
        const meta = extractEnvelopeMeta(vbuf);
        return { ok: true, hash: shortHashUpper(vbuf), email: meta.email, refreshHash: meta.refreshHash };
      } finally {
        vbuf.fill(0);
      }
    } catch {
      return { ok: false, error: '解析凭据写入回包失败' };
    }
  }
  const activeMeta = readVaultTarget(ACTIVE_TARGET, platform);
  const useB64 = activeMeta.exists ? Boolean(activeMeta.isGoKeyringB64) : platform === 'darwin';
  const encodedText = useB64
    ? `${GO_KEYRING_B64_PREFIX}${Buffer.from(envelopeJsonText, 'utf8').toString('base64')}`
    : envelopeJsonText;
  const buf = Buffer.from(encodedText, 'utf8');
  const hash = shortHashUpper(buf);
  const meta = extractEnvelopeMeta(buf);

  try {
    if (platform === 'win32') {
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN32_CRED_PS], {
        input: buf.toString('base64'),
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
        env: { ...process.env, PTMOD_CRED_OP: 'write', PTMOD_CRED_TARGET: target }
      });
      if (res.error || res.status !== 0) {
        return { ok: false, error: (res.stderr || res.stdout || '').trim() || '写入 Windows 凭据管理器失败' };
      }
    } else if (platform === 'darwin') {
      const account = target.replace(/^agy-powertools:account:/, '');
      const res = spawnSync('security', ['add-generic-password', '-U', '-s', VAULT_SERVICE, '-a', account, '-w', encodedText], { encoding: 'utf8', timeout: 8000 });
      if (res.status !== 0) return { ok: false, error: '写入 macOS 钥匙串失败' };
    } else {
      const account = target.replace(/^agy-powertools:account:/, '');
      const res = spawnSync('secret-tool', ['store', '--label=Agy Powertools', 'service', VAULT_SERVICE, 'username', account], { input: buf, timeout: 8000 });
      if (res.status !== 0) return { ok: false, error: '写入 Linux 密钥环失败' };
    }
  } finally {
    buf.fill(0);
  }

  const verified = readVaultTarget(target, platform);
  if (!verified.exists || verified.hash !== hash) {
    return { ok: false, error: '凭据写入后回读指纹校验不一致' };
  }
  return { ok: true, hash, email: verified.email || meta.email, refreshHash: verified.refreshHash || meta.refreshHash };
}

export function inspectActiveVaultMeta(platform = process.platform) {
  const res = readVaultTarget(ACTIVE_TARGET, platform);
  return {
    exists: Boolean(res?.exists),
    email: res?.email || '',
    hash: res?.hash || '',
    refreshHash: res?.refreshHash || ''
  };
}

function readPowertoolsAccounts(filePath) {
  if (!existsSync(filePath)) {
    return { activeId: '', accounts: [], lastAutoSwitchAtMs: 0, pendingSwitch: null, lastSwitch: null };
  }
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.accounts)) return parsed;
  } catch {}
  return { activeId: '', accounts: [], lastAutoSwitchAtMs: 0, pendingSwitch: null, lastSwitch: null };
}

function appendAccountTimeline(timelinePath, email, sinceMs) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return false;
  let timeline = [];
  if (existsSync(timelinePath)) {
    try {
      const parsed = JSON.parse(readFileSync(timelinePath, 'utf8'));
      if (Array.isArray(parsed)) timeline = parsed.filter(e => e && typeof e.email === 'string' && Number.isFinite(e.sinceMs));
    } catch {}
  }
  const ts = Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs : Date.now();
  if (!timeline.length) {
    timeline.push({ email: cleanEmail, sinceMs: ts });
    atomicWriteJson(timelinePath, timeline);
    return true;
  }
  const last = timeline[timeline.length - 1];
  if (normalizeEmail(last.email) === cleanEmail) return false;
  const effectiveSince = ts > last.sinceMs ? ts : last.sinceMs + 1;
  timeline.push({ email: cleanEmail, sinceMs: effectiveSince });
  if (timeline.length > 500) timeline = timeline.slice(-500);
  atomicWriteJson(timelinePath, timeline);
  return true;
}

export function importRtAccountToStore({ paths, rtState, credentialInput, email = '', alias = '', switchNow = false }) {
  const rawItems = parseRefreshTokenBatch(credentialInput);
  const isBatch = rawItems.length > 1;
  const cleanInputAlias = sanitizeShortText(String(alias || ''), 40);

  let resolvedItems = [];
  if (!isBatch) {
    const parsed = rawItems[0];
    const inputEmail = normalizeEmail(email);
    if (email && String(email).trim() && !inputEmail) {
      throw new Error('输入的邮箱格式无效');
    }
    if (parsed.email && inputEmail && parsed.email !== inputEmail) {
      throw new Error(`输入的邮箱 (${inputEmail}) 与凭据内邮箱 (${parsed.email}) 不一致`);
    }
    const finalEmail = parsed.email || inputEmail;
    if (!finalEmail) {
      throw new Error('粘贴裸 Refresh Token 时请填写对应的 Google 账号邮箱');
    }
    resolvedItems.push({
      ...parsed,
      finalEmail,
      cleanAlias: sanitizeShortText(cleanInputAlias || parsed.alias || '', 40),
      cleanNote: sanitizeShortText(parsed.note || '', 80)
    });
  } else {
    const dedupMap = new Map();
    for (let i = 0; i < rawItems.length; i += 1) {
      const item = rawItems[i];
      const finalEmail = normalizeEmail(item.email);
      if (!finalEmail) {
        throw new Error(`批量凭据第 ${i + 1} 项缺少有效邮箱 (email) 字段`);
      }
      dedupMap.set(finalEmail, {
        ...item,
        finalEmail,
        cleanAlias: sanitizeShortText(item.alias || cleanInputAlias || '', 40),
        cleanNote: sanitizeShortText(item.note || '', 80)
      });
    }
    resolvedItems = [...dedupMap.values()];
  }

  const ptState = readPowertoolsAccounts(paths.powertoolsAccountsPath);
  const ts = Date.now();
  const results = [];
  let activeVaultMeta = null;

  for (let idx = 0; idx < resolvedItems.length; idx += 1) {
    const item = resolvedItems[idx];
    const { finalEmail, cleanAlias, cleanNote } = item;
    const itemTags = Array.isArray(item.tags) ? item.tags : [];
    const missingAiCodeScope = evaluateMissingAiCodeScope(item.grantedScopes);
    const existing = ptState.accounts.find(a => normalizeEmail(a?.email) === finalEmail) || null;
    const targetId = existing ? existing.id : `acct-${randomUUID().slice(0, 8)}`;
    const vaultTarget = `agy-powertools:account:${targetId}`;

    const effectiveAccessToken = item.accessToken || `${PLACEHOLDER_AT_PREFIX}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const effectiveExpiry = item.accessToken && item.expiry ? item.expiry : EXPIRED_PLACEHOLDER_ISO;
    const envelopeJson = JSON.stringify({
      token: {
        access_token: effectiveAccessToken,
        token_type: 'Bearer',
        refresh_token: item.refreshToken,
        expiry: effectiveExpiry
      },
      id_token_email: finalEmail
    });

    const saved = writeVaultTarget(vaultTarget, envelopeJson, paths.platform);
    if (!saved.ok) {
      throw new Error(saved.error || `无法将账号 ${finalEmail} 的 RT 凭据写入系统凭据库`);
    }

    const isSwitchTarget = Boolean(switchNow && idx === 0);
    let activeNeedsRelaunch = false;
    let targetRecord = existing;

    if (targetRecord) {
      targetRecord.email = finalEmail;
      targetRecord.hasCredential = true;
      targetRecord.credHash = saved.hash;
      targetRecord.refreshHash = saved.refreshHash;
      targetRecord.invalidCredHash = '';
      targetRecord.invalidRefreshHash = '';
      targetRecord.quarantined = false;
      targetRecord.disabled = false;
      targetRecord.onboardingAccepted = true;
      if (cleanAlias) targetRecord.alias = cleanAlias;
      if (cleanNote && !targetRecord.note) targetRecord.note = cleanNote;
      if (itemTags.length > 0) {
        const mergedTags = sanitizeTagsList([...(Array.isArray(targetRecord.tags) ? targetRecord.tags : []), ...itemTags]);
        if (mergedTags.length > 0) targetRecord.tags = mergedTags;
      }
      if (!targetRecord.tier?.id && item.inferredTier) {
        targetRecord.tier = { ...item.inferredTier };
      }
      if (!targetRecord.name && item.name) targetRecord.name = item.name;
      targetRecord.lastUsedAtMs = ts;

      if (targetRecord.id === ptState.activeId && !isSwitchTarget) {
        if (!activeVaultMeta) activeVaultMeta = readVaultTarget(ACTIVE_TARGET, paths.platform);
        if (!activeVaultMeta.exists || activeVaultMeta.refreshHash !== saved.refreshHash) {
          activeNeedsRelaunch = true;
        }
      }
    } else {
      targetRecord = {
        id: targetId,
        email: finalEmail,
        name: item.name || finalEmail.split('@')[0],
        alias: cleanAlias,
        ...(cleanNote ? { note: cleanNote } : {}),
        ...(itemTags.length > 0 ? { tags: itemTags } : {}),
        avatarUrl: '',
        tier: item.inferredTier ? { ...item.inferredTier } : { id: '', name: '' },
        groups: [],
        disabled: false,
        hasCredential: true,
        credHash: saved.hash,
        refreshHash: saved.refreshHash,
        invalidCredHash: '',
        invalidRefreshHash: '',
        quarantined: false,
        onboardingAccepted: true,
        isGcpTos: false,
        syncedAtMs: null,
        lastUsedAtMs: ts
      };
      ptState.accounts.push(targetRecord);
    }

    const prevMeta = rtState.accounts[finalEmail];
    rtState.accounts[finalEmail] = {
      email: finalEmail,
      loginMethod: 'rt',
      missingAiCodeScope: missingAiCodeScope !== null ? missingAiCodeScope : (prevMeta?.missingAiCodeScope ?? null),
      pendingSwitchSinceMs: isSwitchTarget ? ts : (prevMeta?.pendingSwitchSinceMs ?? null),
      updatedAtMs: ts
    };

    results.push({
      accountId: targetId,
      email: finalEmail,
      name: targetRecord.name || finalEmail,
      alias: targetRecord.alias || '',
      tags: Array.isArray(targetRecord.tags) ? targetRecord.tags : [],
      created: !existing,
      updated: Boolean(existing),
      activeNeedsRelaunch,
      missingAiCodeScope: rtState.accounts[finalEmail].missingAiCodeScope
    });
  }

  atomicWriteJson(paths.powertoolsAccountsPath, ptState);
  atomicWriteJson(paths.statePath, rtState);

  const primary = results[0];
  return {
    ok: true,
    importedCount: results.length,
    createdCount: results.filter(r => r.created).length,
    updatedCount: results.filter(r => r.updated).length,
    accountId: primary.accountId,
    email: primary.email,
    emails: results.map(r => r.email),
    name: primary.name,
    alias: primary.alias,
    tags: primary.tags,
    created: primary.created,
    updated: primary.updated,
    activeNeedsRelaunch: results.some(r => r.activeNeedsRelaunch),
    missingAiCodeScope: primary.missingAiCodeScope
  };
}

export function syncActiveAccountFromRenderer({ paths, rtState, snapshot = {} }) {
  const email = normalizeEmail(snapshot.email);
  if (!email) return { ok: true, changedState: false, recoveredSwitch: false };

  let changedRtState = false;
  const liveMissingVoice = evaluateMissingAiCodeScope(snapshot.grantedScopes);
  const existingMeta = rtState.accounts[email];

  if (existingMeta) {
    if (liveMissingVoice !== null && existingMeta.missingAiCodeScope !== liveMissingVoice) {
      existingMeta.missingAiCodeScope = liveMissingVoice;
      existingMeta.updatedAtMs = Date.now();
      changedRtState = true;
    }
  }

  let recoveredSwitch = false;
  let updatedAvatarOrProfile = false;
  if (existsSync(paths.powertoolsAccountsPath)) {
    const ptState = readPowertoolsAccounts(paths.powertoolsAccountsPath);
    if (ptState.accounts.length > 0) {
      const validEmails = new Set(ptState.accounts.map(a => normalizeEmail(a?.email)).filter(Boolean));
      for (const [savedEmail, entry] of Object.entries(rtState.accounts || {})) {
        if (!validEmails.has(savedEmail) && !entry?.pendingSwitchSinceMs) {
          delete rtState.accounts[savedEmail];
          changedRtState = true;
        }
      }
    }
    const target = ptState.accounts.find(a => normalizeEmail(a?.email) === email) || null;
    if (target) {
      let ptDirty = false;
      const pending = ptState.pendingSwitch;
      // 若存在卡住或手动完成的切换，且桌面身份与系统活跃凭据均已匹配目标邮箱，立即解锁并回填时间线
      if (pending && normalizeEmail(pending.targetEmail) === email) {
        const activeVault = readVaultTarget(ACTIVE_TARGET, paths.platform);
        if (!activeVault.exists || !activeVault.email || activeVault.email === email) {
          const sinceMs = existingMeta?.pendingSwitchSinceMs || pending.atMs || Date.now();
          ptState.pendingSwitch = null;
          ptState.activeId = target.id;
          if (ptState.lastSwitch && normalizeEmail(ptState.lastSwitch.targetEmail) === email) {
            ptState.lastSwitch.outcome = 'confirmed';
          }
          appendAccountTimeline(paths.powertoolsTimelinePath, email, sinceMs);
          if (existingMeta && existingMeta.pendingSwitchSinceMs) {
            existingMeta.pendingSwitchSinceMs = null;
            changedRtState = true;
          }
          ptDirty = true;
          recoveredSwitch = true;
        }
      }

      const cleanAvatar = typeof snapshot.avatarUrl === 'string' && snapshot.avatarUrl.length <= 48000 && AVATAR_DATA_RE.test(snapshot.avatarUrl)
        ? snapshot.avatarUrl
        : '';
      if (cleanAvatar && target.avatarUrl !== cleanAvatar) {
        target.avatarUrl = cleanAvatar;
        ptDirty = true;
        updatedAvatarOrProfile = true;
      }
      if (typeof snapshot.name === 'string' && snapshot.name.trim() && (!target.name || target.name === email.split('@')[0])) {
        target.name = snapshot.name.trim();
        ptDirty = true;
        updatedAvatarOrProfile = true;
      }
      const rawTier = snapshot.tier && typeof snapshot.tier === 'object' ? snapshot.tier : null;
      const nextPlanId = String(rawTier?.id || snapshot.planId || '').trim().slice(0, 120);
      const nextPlanName = String(rawTier?.name || snapshot.plan || '').trim().slice(0, 120);
      const nextUpgradeText = typeof rawTier?.upgradeSubscriptionText === 'string' ? rawTier.upgradeSubscriptionText.trim().slice(0, 300) : '';
      const nextUpgradeUri = typeof rawTier?.upgradeSubscriptionUri === 'string' ? rawTier.upgradeSubscriptionUri.trim().slice(0, 500) : '';
      const nextMultiplier = rawTier?.multiplier === 5 || rawTier?.multiplier === 20 ? rawTier.multiplier : null;
      if (
        nextPlanId && (
          !target.tier?.id ||
          target.tier.id !== nextPlanId ||
          (nextUpgradeText && target.tier?.upgradeSubscriptionText !== nextUpgradeText) ||
          (nextUpgradeUri && target.tier?.upgradeSubscriptionUri !== nextUpgradeUri) ||
          (nextMultiplier && target.tier?.multiplier !== nextMultiplier)
        )
      ) {
        const samePlan = target.tier?.id === nextPlanId;
        const keptMultiplier = nextMultiplier || (samePlan && (target.tier?.multiplier === 5 || target.tier?.multiplier === 20) ? target.tier.multiplier : null);
        target.tier = {
          id: nextPlanId,
          name: nextPlanName || (samePlan ? String(target.tier?.name || '') : ''),
          ...(typeof rawTier?.description === 'string' && rawTier.description.trim() ? { description: rawTier.description.trim().slice(0, 200) } : {}),
          ...(nextUpgradeText ? { upgradeSubscriptionText: nextUpgradeText } : {}),
          ...(nextUpgradeUri ? { upgradeSubscriptionUri: nextUpgradeUri } : {}),
          ...(keptMultiplier ? { multiplier: keptMultiplier } : {})
        };
        ptDirty = true;
        updatedAvatarOrProfile = true;
      }

      if (ptDirty) {
        atomicWriteJson(paths.powertoolsAccountsPath, ptState);
      }
    }
  }

  if (changedRtState) {
    atomicWriteJson(paths.statePath, rtState);
  }

  return {
    ok: true,
    changedState: changedRtState,
    recoveredSwitch,
    updatedAvatarOrProfile
  };
}
