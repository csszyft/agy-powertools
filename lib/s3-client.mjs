/**
 * Zero-dependency S3-compatible object storage client (Cloud Sync Phase 2, Part 1/2).
 *
 * Implements the same 11-method storage contract as lib/webdav-client.mjs:
 * - Snapshots: test, ensureFolder, list, download, upload, delete
 * - Usage archives: ensureUsageFolder, listUsage, downloadUsage, uploadUsage, deleteUsage
 *
 * Uses only Node built-ins (node:buffer, node:crypto) for AWS Signature v4 signing
 * and shares constants/error codes with lib/webdav-client.mjs so WebDAV and S3 can
 * plug into the same non-secret sync pipeline without adding SDK dependencies.
 */
import { Buffer } from 'node:buffer';
import { createHash, createHmac } from 'node:crypto';
import { SNAPSHOT_MAX_BYTES, USAGE_ARCHIVE_MAX_BYTES, USAGE_FILE_RE, webdavError } from './webdav-client.mjs';

export { SNAPSHOT_MAX_BYTES, USAGE_ARCHIVE_MAX_BYTES, USAGE_FILE_RE };

const XML_MAX_BYTES = 2 * 1024 * 1024;
const ERROR_BODY_MAX_BYTES = 64 * 1024;
const MAX_LIST_ITEMS = 500;
const MAX_LIST_PAGES = 10;
const FILE_RE = /^agy-v1-([0-9a-f]{64})-([a-z0-9][a-z0-9-]{0,31})\.json\.gz$/;
const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const REGION_RE = /^[a-z0-9][a-z0-9-]{0,63}$/i;
const UNSAFE = /[\x00-\x20\x7f\\]/;
const CTRL_RE = /[\x00-\x1f\x7f]/;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export function encodeRfc3986(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function encodeS3Path(path) {
  if (typeof path !== 'string' || path === '') return '';
  return path.split('/').map(segment => encodeRfc3986(segment)).join('/');
}

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function asciiCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pathParts(path) {
  return path.split('/').filter(Boolean).map(part => {
    let decoded;
    try {
      decoded = decodeURIComponent(part);
    } catch {
      throw webdavError('webdavEndpoint');
    }
    if (decoded === '.' || decoded === '..' || /[\x00-\x1f\x7f/\\%?#]/.test(decoded)) {
      throw webdavError('webdavEndpoint');
    }
    return decoded;
  });
}

function prefixParts(prefix) {
  if (prefix === undefined || prefix === null || prefix === '') return [];
  if (typeof prefix !== 'string' || prefix.length > 1024 || /[\x00-\x1f\x7f\\?#]/.test(prefix)) {
    throw webdavError('webdavEndpoint');
  }
  const parts = pathParts(prefix);
  if (parts.length > 8) throw webdavError('webdavEndpoint');
  return parts;
}

function isIpOrLocalhost(hostname) {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.localhost')) return true;
  if (lower.startsWith('[') || lower.includes(':')) return true;
  return IPV4_RE.test(lower);
}

export function s3Endpoint({ endpoint, bucket, region = 'auto', prefix = '', pathStyle = true } = {}) {
  try {
    if (typeof endpoint !== 'string' || UNSAFE.test(endpoint) || !/^https?:\/\/[^/]+/i.test(endpoint) || /[?#]/.test(endpoint)) {
      throw new Error();
    }
    const [, authority, path = ''] = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(endpoint);
    const url = new URL(endpoint);
    if (authority.includes('@') || url.username || url.password) throw new Error();
    if (typeof bucket !== 'string' || !BUCKET_RE.test(bucket) || bucket.includes('..') || IPV4_RE.test(bucket)) {
      throw new Error();
    }
    if (typeof region !== 'string') throw new Error();
    const normalizedRegion = (region.trim() || 'auto').toLowerCase();
    if (!REGION_RE.test(normalizedRegion)) throw new Error();
    if (typeof pathStyle !== 'boolean') throw new Error();
    if (!pathStyle && isIpOrLocalhost(url.hostname)) throw new Error();

    const baseParts = pathParts(path);
    const normalizedPrefixParts = prefixParts(prefix);
    const normalizedPrefix = normalizedPrefixParts.length ? `${normalizedPrefixParts.join('/')}/` : '';
    const usagePrefix = `${normalizedPrefix}usage/`;
    const origin = url.origin;
    const keyScope = `s3|${origin}|${bucket}`;

    const requestOrigin = pathStyle ? origin : `${url.protocol}//${bucket}.${url.host}`;
    const baseHref = baseParts.length ? `/${baseParts.map(encodeRfc3986).join('/')}/` : '/';
    const bucketPathParts = pathStyle ? [...baseParts, bucket] : baseParts;
    const bucketRootHref = bucketPathParts.length ? `/${bucketPathParts.map(encodeRfc3986).join('/')}/` : '/';
    const bucketRoot = new URL(bucketRootHref, requestOrigin);

    const buildQueryUrl = (query = {}) => {
      const target = new URL(bucketRoot.href);
      const pairs = [];
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        pairs.push([encodeRfc3986(key), encodeRfc3986(String(value))]);
      }
      pairs.sort((a, b) => asciiCompare(a[0], b[0]) || asciiCompare(a[1], b[1]));
      if (pairs.length) {
        target.search = `?${pairs.map(([k, v]) => `${k}=${v}`).join('&')}`;
      }
      return target;
    };

    const objectUrl = key => {
      if (typeof key !== 'string' || !key || CTRL_RE.test(key) || /[\\?#]/.test(key) || key.startsWith('/') || key.endsWith('/')) {
        throw webdavError('webdavSnapshot');
      }
      const segments = key.split('/');
      for (const segment of segments) {
        if (!segment || segment === '.' || segment === '..') throw webdavError('webdavSnapshot');
      }
      return new URL(`${bucketRootHref}${segments.map(encodeRfc3986).join('/')}`, requestOrigin);
    };

    return {
      origin,
      requestOrigin,
      baseUrl: new URL(baseHref, requestOrigin),
      bucket,
      region: normalizedRegion,
      prefix: normalizedPrefix,
      usagePrefix,
      pathStyle,
      keyScope,
      bucketUrl: buildQueryUrl,
      objectUrl
    };
  } catch (error) {
    if (error?.code === 'webdavEndpoint') throw error;
    throw webdavError('webdavEndpoint');
  }
}

function formatAmzDate(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(date.getTime())) throw webdavError('webdavAuth');
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function canonicalizeUri(pathname) {
  if (!pathname || pathname === '/') return '/';
  return pathname.split('/').map(segment => {
    if (!segment) return '';
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      decoded = segment;
    }
    return encodeRfc3986(decoded);
  }).join('/');
}

function canonicalizeQuery(searchParams) {
  const pairs = [];
  for (const [key, value] of searchParams.entries()) {
    pairs.push([encodeRfc3986(key), encodeRfc3986(value)]);
  }
  pairs.sort((a, b) => asciiCompare(a[0], b[0]) || asciiCompare(a[1], b[1]));
  return pairs.map(([key, value]) => `${key}=${value}`).join('&');
}

function toPayloadBuffer(body) {
  if (body === null || body === undefined) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  return Buffer.from(String(body), 'utf8');
}

export function signS3Request({
  method,
  url,
  region,
  service = 's3',
  accessKeyId,
  secretAccessKey,
  headers = {},
  body = null,
  now = new Date()
} = {}) {
  if (
    typeof accessKeyId !== 'string' || !accessKeyId.length || CTRL_RE.test(accessKeyId) ||
    typeof secretAccessKey !== 'string' || !secretAccessKey.length || CTRL_RE.test(secretAccessKey)
  ) {
    throw webdavError('webdavAuth');
  }
  if (typeof region !== 'string' || !REGION_RE.test(region.trim())) {
    throw webdavError('webdavEndpoint');
  }
  const normRegion = region.trim().toLowerCase();
  const normMethod = String(method || 'GET').toUpperCase();
  const targetUrl = url instanceof URL ? url : new URL(String(url));
  const amzDate = formatAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(toPayloadBuffer(body));

  const canonicalMap = new Map();
  const outgoingHeaders = {};
  for (const [rawKey, rawValue] of Object.entries(headers || {})) {
    if (rawValue === undefined || rawValue === null) continue;
    const lowerKey = rawKey.toLowerCase();
    const normValue = String(rawValue).trim().replace(/\s+/g, ' ');
    if (lowerKey === 'authorization' || lowerKey === 'x-amz-date' || lowerKey === 'x-amz-content-sha256') continue;
    canonicalMap.set(lowerKey, normValue);
    if (lowerKey !== 'host') outgoingHeaders[rawKey] = normValue;
  }
  if (!canonicalMap.has('host')) {
    canonicalMap.set('host', targetUrl.host.toLowerCase());
  }
  canonicalMap.set('x-amz-content-sha256', payloadHash);
  canonicalMap.set('x-amz-date', amzDate);

  const sortedHeaderNames = [...canonicalMap.keys()].sort(asciiCompare);
  const canonicalHeaders = sortedHeaderNames.map(name => `${name}:${canonicalMap.get(name)}\n`).join('');
  const signedHeaders = sortedHeaderNames.join(';');
  const canonicalUri = canonicalizeUri(targetUrl.pathname);
  const canonicalQuery = canonicalizeQuery(targetUrl.searchParams);

  const canonicalRequest = [
    normMethod,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');

  const credentialScope = `${dateStamp}/${normRegion}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, normRegion);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  outgoingHeaders['x-amz-date'] = amzDate;
  outgoingHeaders['x-amz-content-sha256'] = payloadHash;
  outgoingHeaders.Authorization = authorization;

  return {
    amzDate,
    dateStamp,
    payloadHash,
    signedHeaders,
    canonicalRequest,
    stringToSign,
    signature,
    authorization,
    headers: outgoingHeaders
  };
}

async function boundedBody(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw webdavError('webdavLimit');
  }
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw webdavError('webdavLimit');
      chunks.push(value);
    }
    return Buffer.concat(chunks, bytes);
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function xmlText(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity.startsWith('#')) {
      const hex = entity[1].toLowerCase() === 'x';
      return String.fromCodePoint(Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10));
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity.toLowerCase()];
  });
}

export function parseS3ListObjectsXml(xml) {
  if (typeof xml !== 'string') throw webdavError('webdavXml');
  if (Buffer.byteLength(xml) > XML_MAX_BYTES) throw webdavError('webdavLimit');
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw webdavError('webdavXml');
  const tokens = /<!--[^]*?-->|<\?[^]*?\?>|<!\[CDATA\[([^]*?)\]\]>|<(\/?)([\w.-]+(?::[\w.-]+)?)(?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(\/?)>|([^<]+)/gy;
  const stack = [];
  const contents = [];
  const result = { isTruncated: false, nextContinuationToken: '', contents };
  let root = false;
  let item = null;
  let index = 0;

  while (index < xml.length) {
    const match = tokens.exec(xml);
    if (!match || stack.length > 32) throw webdavError('webdavXml');
    index = tokens.lastIndex;
    const [, cdata, closing, qname, selfClosing, text] = match;
    const parent = stack.at(-1);
    if (!qname) {
      if (parent?.capture) parent.text += cdata ?? (text ? xmlText(text) : '');
      else if (!parent && (cdata !== undefined || text?.trim())) throw webdavError('webdavXml');
      continue;
    }
    const name = qname.split(':').at(-1);
    if (!closing) {
      if (parent?.capture) throw webdavError('webdavXml');
      if (!parent) {
        if (root || name !== 'ListBucketResult') throw webdavError('webdavXml');
        root = true;
      }
      if (stack.length === 1 && name === 'Contents') {
        if (contents.length >= MAX_LIST_ITEMS + 1) throw webdavError('webdavLimit');
        item = {};
      }
      const path = stack.map(entry => entry.name).join('/');
      const capture = path === 'ListBucketResult' && (name === 'IsTruncated' || name === 'NextContinuationToken')
        ? { target: result, field: name }
        : path === 'ListBucketResult/Contents' && item && (name === 'Key' || name === 'Size' || name === 'LastModified')
          ? { target: item, field: name }
          : null;
      stack.push({ qname, name, capture, text: '' });
    }
    if (closing || selfClosing) {
      const entry = stack.pop();
      if (!entry || entry.qname !== qname || (closing && selfClosing)) throw webdavError('webdavXml');
      if (entry.capture) {
        const { target, field } = entry.capture;
        if (field === 'IsTruncated') {
          if (Object.hasOwn(target, '_hasTruncated')) throw webdavError('webdavXml');
          target._hasTruncated = true;
          target.isTruncated = entry.text.trim().toLowerCase() === 'true';
        } else if (field === 'NextContinuationToken') {
          if (Object.hasOwn(target, '_hasToken')) throw webdavError('webdavXml');
          target._hasToken = true;
          target.nextContinuationToken = entry.text.trim();
        } else {
          if (Object.hasOwn(target, field)) throw webdavError('webdavXml');
          target[field] = field === 'Key' ? entry.text : entry.text.trim();
        }
      }
      if (item && stack.length === 1 && name === 'Contents') {
        contents.push({
          key: item.Key ?? '',
          size: item.Size ?? '',
          lastModified: item.LastModified ?? ''
        });
        item = null;
      }
    }
  }
  if (!root || stack.length) throw webdavError('webdavXml');
  delete result._hasTruncated;
  delete result._hasToken;
  return result;
}

function parseDirectRows(contents, prefix, pattern, mapRow) {
  const rows = new Map();
  for (const entry of contents) {
    if (!entry.key || !entry.key.startsWith(prefix)) continue;
    const file = entry.key.slice(prefix.length);
    if (!file || file.includes('/')) continue;
    const match = pattern.exec(file);
    if (!match) continue;
    const bytes = /^\d+$/.test(entry.size) && Number.isSafeInteger(Number(entry.size)) ? Number(entry.size) : null;
    const parsedTime = Date.parse(entry.lastModified);
    const timestamp = Number.isFinite(parsedTime) ? parsedTime : null;
    rows.set(file, mapRow(file, match, bytes, timestamp));
  }
  if (rows.size > MAX_LIST_ITEMS) throw webdavError('webdavLimit');
  return [...rows.values()].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0) || a.file.localeCompare(b.file));
}

export function parseS3Listing(xml, prefix = '') {
  const parsed = parseS3ListObjectsXml(xml);
  return parseDirectRows(parsed.contents, prefix, FILE_RE, (file, match, bytes, timestamp) => ({
    file,
    fingerprint: match[1],
    device: match[2],
    bytes,
    timestamp
  }));
}

export function parseS3UsageListing(xml, usagePrefix = 'usage/') {
  const parsed = parseS3ListObjectsXml(xml);
  return parseDirectRows(parsed.contents, usagePrefix, USAGE_FILE_RE, (file, match, bytes, timestamp) => ({
    file,
    deviceId: match[1],
    bytes,
    timestamp
  }));
}

export function createS3Client(endpoint, { accessKeyId = '', secretAccessKey = '', fetchImpl = fetch, now = () => new Date() } = {}) {
  async function request(url, method, { headers = {}, body = null, limit, accepted = [], mapNotFound = null } = {}) {
    const signed = signS3Request({
      method,
      url,
      region: endpoint.region,
      accessKeyId,
      secretAccessKey,
      headers,
      body,
      now: now()
    });
    const signal = AbortSignal.timeout(15000);
    try {
      const response = await fetchImpl(url, {
        method,
        body: body === null || body === undefined ? undefined : body,
        signal,
        redirect: 'manual',
        headers: signed.headers
      });
      if (REDIRECT_STATUSES.has(response.status)) {
        await response.body?.cancel();
        throw webdavError('webdavRedirect');
      }
      if (!response.ok || limit === undefined) {
        if (response.status === 404 && typeof mapNotFound === 'function') {
          const errorBytes = await boundedBody(response, ERROR_BODY_MAX_BYTES).catch(() => Buffer.alloc(0));
          throw webdavError(mapNotFound(errorBytes.toString('utf8')));
        }
        await response.body?.cancel();
        if (accepted.includes(response.status) || response.ok) return response.status;
        throw webdavError(response.status === 401 || response.status === 403 ? 'webdavAuth' : 'webdavNetwork');
      }
      return await boundedBody(response, limit);
    } catch (error) {
      if (String(error?.code).startsWith('webdav')) throw error;
      throw webdavError('webdavNetwork');
    }
  }

  async function listPrefix(prefix, pattern, mapRow) {
    const allContents = [];
    let token = '';
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const url = endpoint.bucketUrl({
        'list-type': '2',
        delimiter: '/',
        'max-keys': MAX_LIST_ITEMS,
        ...(prefix ? { prefix } : {}),
        ...(token ? { 'continuation-token': token } : {})
      });
      const bytes = await request(url, 'GET', {
        limit: XML_MAX_BYTES,
        mapNotFound: body => /<Code>\s*NoSuchBucket\s*<\/Code>/i.test(body) ? 'webdavEndpoint' : 'webdavNetwork'
      });
      const parsed = parseS3ListObjectsXml(bytes.toString('utf8'));
      for (const entry of parsed.contents) {
        if (allContents.length >= MAX_LIST_ITEMS + 1) throw webdavError('webdavLimit');
        allContents.push(entry);
      }
      if (!parsed.isTruncated || !parsed.nextContinuationToken) {
        return parseDirectRows(allContents, prefix, pattern, mapRow);
      }
      token = parsed.nextContinuationToken;
    }
    throw webdavError('webdavLimit');
  }

  function snapshotUrl(file) {
    if (typeof file !== 'string' || !FILE_RE.test(file)) throw webdavError('webdavSnapshot');
    return endpoint.objectUrl(`${endpoint.prefix}${file}`);
  }

  function usageUrl(file) {
    if (typeof file !== 'string' || !USAGE_FILE_RE.test(file)) throw webdavError('webdavSnapshot');
    return endpoint.objectUrl(`${endpoint.usagePrefix}${file}`);
  }

  return {
    async test() {
      const url = endpoint.bucketUrl({
        'list-type': '2',
        'max-keys': '1',
        ...(endpoint.prefix ? { prefix: endpoint.prefix } : {})
      });
      const bytes = await request(url, 'GET', {
        limit: XML_MAX_BYTES,
        mapNotFound: body => /<Code>\s*NoSuchBucket\s*<\/Code>/i.test(body) ? 'webdavEndpoint' : 'webdavNetwork'
      });
      parseS3ListObjectsXml(bytes.toString('utf8'));
    },
    async ensureFolder() {},
    list: () => listPrefix(endpoint.prefix, FILE_RE, (file, match, bytes, timestamp) => ({
      file,
      fingerprint: match[1],
      device: match[2],
      bytes,
      timestamp
    })),
    download: file => request(snapshotUrl(file), 'GET', { limit: SNAPSHOT_MAX_BYTES }),
    upload: (file, body) => request(snapshotUrl(file), 'PUT', { headers: { 'Content-Type': 'application/gzip', 'If-None-Match': '*' }, body, accepted: [412] }),
    delete: file => request(snapshotUrl(file), 'DELETE', { accepted: [200, 204, 404] }),
    async ensureUsageFolder() {},
    listUsage: () => listPrefix(endpoint.usagePrefix, USAGE_FILE_RE, (file, match, bytes, timestamp) => ({
      file,
      deviceId: match[1],
      bytes,
      timestamp
    })),
    downloadUsage: file => request(usageUrl(file), 'GET', { limit: USAGE_ARCHIVE_MAX_BYTES }),
    uploadUsage: (file, body) => request(usageUrl(file), 'PUT', { headers: { 'Content-Type': 'application/gzip' }, body }),
    deleteUsage: file => request(usageUrl(file), 'DELETE', { accepted: [200, 204, 404] })
  };
}
