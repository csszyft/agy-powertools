import { Buffer } from 'node:buffer';

export const SNAPSHOT_MAX_BYTES = 8 * 1024 * 1024;
export const USAGE_ARCHIVE_MAX_BYTES = 16 * 1024 * 1024;
const XML_MAX_BYTES = 2 * 1024 * 1024;
const MAX_LIST_ITEMS = 500;
const FILE_RE = /^agy-v1-([0-9a-f]{64})-([a-z0-9][a-z0-9-]{0,31})\.json\.gz$/;
export const USAGE_FILE_RE = /^agy-usage-v1-([a-zA-Z0-9][a-zA-Z0-9._-]{3,127})\.json\.gz$/;
const UNSAFE = /[\x00-\x20\x7f\\]/;
const PROP_BODY = '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>';

export function webdavError(code) {
  return Object.assign(new Error(code), { code });
}

function pathParts(path) {
  return path.split('/').filter(Boolean).map(part => {
    const decoded = decodeURIComponent(part);
    if (decoded === '.' || decoded === '..' || /[\x00-\x1f\x7f/\\%?#]/.test(decoded)) throw webdavError('webdavEndpoint');
    return decoded;
  });
}

export function webdavEndpoint(raw, folder = '') {
  try {
    if (typeof raw !== 'string' || UNSAFE.test(raw) || !/^https?:\/\/[^/]+/i.test(raw) || /[?#]/.test(raw)) throw new Error();
    const [, authority, path = ''] = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(raw);
    const url = new URL(raw);
    if (authority.includes('@') || url.username || url.password) throw new Error();
    const baseParts = pathParts(path);
    const folderParts = pathParts(folder);
    const build = parts => new URL(`/${parts.map(encodeURIComponent).join('/')}${parts.length ? '/' : ''}`, url.origin);
    const collections = folderParts.map((_, index) => build([...baseParts, ...folderParts.slice(0, index + 1)]));
    return { origin: url.origin, server: build(baseParts), directory: collections.at(-1) ?? build(baseParts), collections };
  } catch {
    throw webdavError('webdavEndpoint');
  }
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
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity];
  });
}

function directFile(href, directory) {
  try {
    if (!href || UNSAFE.test(href) || href.startsWith('//') || /[?#]/.test(href) || /^https?:\/\/[^/]*@/i.test(href)) return;
    // Inspect the raw path before URL resolves dot segments.
    pathParts(href.replace(/^https?:\/\/[^/]+/i, ''));
    const url = new URL(href, directory);
    if (url.pathname.includes('//') || url.origin !== directory.origin || url.username || url.password || url.pathname.endsWith('/')) return;
    const parts = pathParts(url.pathname);
    const file = parts.pop();
    const base = pathParts(directory.pathname);
    if (parts.length !== base.length || !parts.every((part, index) => part === base[index])) return;
    return file;
  } catch { return undefined; }
}

function parseResponses(xml) {
  if (Buffer.byteLength(xml) > XML_MAX_BYTES) throw webdavError('webdavLimit');
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) throw webdavError('webdavXml');
  const tokens = /<!--[^]*?-->|<\?[^]*?\?>|<!\[CDATA\[([^]*?)\]\]>|<(\/?)([\w.-]+(?::[\w.-]+)?)(?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(\/?)>|([^<]+)/gy;
  const stack = [];
  const responses = [];
  let root = false;
  let row;
  let propstat;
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
        if (root || name !== 'multistatus') throw webdavError('webdavXml');
        root = true;
      }
      if (stack.length === 1 && name === 'response') {
        if (responses.length >= MAX_LIST_ITEMS + 1) throw webdavError('webdavLimit');
        row = { properties: [] };
      }
      if (row && stack.length === 2 && name === 'propstat') propstat = {};
      const path = stack.map(entry => entry.name).join('/');
      const capture = (path === 'multistatus/response' && ['href', 'status'].includes(name)) ? row
        : (path === 'multistatus/response/propstat' && name === 'status') ||
          (path === 'multistatus/response/propstat/prop' && ['getcontentlength', 'getlastmodified'].includes(name)) ? propstat : null;
      stack.push({ qname, name, capture, text: '' });
    }
    if (closing || selfClosing) {
      const entry = stack.pop();
      if (!entry || entry.qname !== qname || (closing && selfClosing)) throw webdavError('webdavXml');
      if (entry.capture) {
        if (Object.hasOwn(entry.capture, name)) throw webdavError('webdavXml');
        entry.capture[name] = entry.text.trim();
      }
      if (row && stack.length === 2 && name === 'propstat') {
        row.properties.push(propstat);
        propstat = null;
      }
      if (row && stack.length === 1 && name === 'response') {
        responses.push(row);
        row = null;
      }
    }
  }
  if (!root || stack.length) throw webdavError('webdavXml');
  return responses;
}

export function parseWebdavListing(xml, directory) {
  const rows = new Map();
  const ok = status => /^HTTP\/\S+ 200(?:\s|$)/.test(status);
  let responses;
  try { responses = parseResponses(xml); } catch (error) {
    throw error.code ? error : webdavError('webdavXml');
  }
  for (const response of responses) {
    const file = directFile(response.href, directory);
    const match = FILE_RE.exec(file ?? '');
    if (!match) continue;
    const properties = response.properties.filter(item => ok(item.status));
    if (!properties.length && (response.properties.length || !ok(response.status))) continue;
    const bytes = properties.find(item => item.getcontentlength)?.getcontentlength;
    const timestamp = Date.parse(properties.find(item => item.getlastmodified)?.getlastmodified);
    rows.set(file, {
      file, fingerprint: match[1], device: match[2],
      bytes: /^\d+$/.test(bytes) && Number.isSafeInteger(Number(bytes)) ? Number(bytes) : null,
      timestamp: Number.isFinite(timestamp) ? timestamp : null
    });
  }
  if (rows.size > MAX_LIST_ITEMS) throw webdavError('webdavLimit');
  return [...rows.values()].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0) || a.file.localeCompare(b.file));
}

export function parseWebdavUsageListing(xml, usageDirectory) {
  const rows = new Map();
  const ok = status => /^HTTP\/\S+ 200(?:\s|$)/.test(status);
  let responses;
  try { responses = parseResponses(xml); } catch (error) {
    throw error.code ? error : webdavError('webdavXml');
  }
  for (const response of responses) {
    const file = directFile(response.href, usageDirectory);
    const match = USAGE_FILE_RE.exec(file ?? '');
    if (!match) continue;
    const properties = response.properties.filter(item => ok(item.status));
    if (!properties.length && (response.properties.length || !ok(response.status))) continue;
    const bytes = properties.find(item => item.getcontentlength)?.getcontentlength;
    const timestamp = Date.parse(properties.find(item => item.getlastmodified)?.getlastmodified);
    rows.set(file, {
      file, deviceId: match[1],
      bytes: /^\d+$/.test(bytes) && Number.isSafeInteger(Number(bytes)) ? Number(bytes) : null,
      timestamp: Number.isFinite(timestamp) ? timestamp : null
    });
  }
  if (rows.size > MAX_LIST_ITEMS) throw webdavError('webdavLimit');
  return [...rows.values()].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0) || a.file.localeCompare(b.file));
}

export function createWebdavClient(endpoint, { username = '', password = '', fetchImpl = fetch } = {}) {
  const authorization = username || password ? `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}` : '';
  async function request(url, method, { headers, body, limit, accepted = [] } = {}) {
    const signal = AbortSignal.timeout(15000);
    try {
      for (let redirects = 0; redirects <= 3; redirects++) {
        const response = await fetchImpl(url, {
          method, body, signal, redirect: 'manual',
          headers: { ...headers, ...(authorization ? { Authorization: authorization } : {}) }
        });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.get('location');
          await response.body?.cancel();
          if (!location || redirects === 3 || (method !== 'GET' && response.status < 307)) throw webdavError('webdavRedirect');
          let next;
          try {
            if (UNSAFE.test(location) || /^(?:https?:)?\/\/[^/]*@/i.test(location)) throw new Error();
            next = new URL(location, url);
          } catch { throw webdavError('webdavRedirect'); }
          if (next.origin !== endpoint.origin || next.username || next.password || next.hash || next.search) throw webdavError('webdavRedirect');
          url = next;
          continue;
        }
        if (!response.ok || limit === undefined) {
          await response.body?.cancel();
          if (accepted.includes(response.status) || response.ok) return response.status;
          throw webdavError(response.status === 401 || response.status === 403 ? 'webdavAuth' : 'webdavNetwork');
        }
        return await boundedBody(response, limit);
      }
    } catch (error) {
      if (String(error?.code).startsWith('webdav')) throw error;
      throw webdavError('webdavNetwork');
    }
  }

  function fileUrl(file) {
    if (typeof file !== 'string' || !FILE_RE.test(file)) throw webdavError('webdavSnapshot');
    return new URL(file, endpoint.directory);
  }

  function usageFileUrl(file) {
    if (typeof file !== 'string' || !USAGE_FILE_RE.test(file)) throw webdavError('webdavSnapshot');
    return new URL(file, usageDirectory);
  }

  const usageDirectory = new URL('usage/', endpoint.directory);

  return {
    async test() {
      const xml = await request(endpoint.server, 'PROPFIND', { headers: { Depth: '0', 'Content-Type': 'application/xml' }, body: PROP_BODY, limit: XML_MAX_BYTES });
      parseWebdavListing(xml.toString('utf8'), endpoint.server);
    },
    async list() {
      const result = await request(endpoint.directory, 'PROPFIND', { headers: { Depth: '1', 'Content-Type': 'application/xml' }, body: PROP_BODY, limit: XML_MAX_BYTES, accepted: [404] });
      return result === 404 ? [] : parseWebdavListing(result.toString('utf8'), endpoint.directory);
    },
    async ensureFolder() {
      for (const folder of endpoint.collections) await request(folder, 'MKCOL', { accepted: [405] });
    },
    download: file => request(fileUrl(file), 'GET', { limit: SNAPSHOT_MAX_BYTES }),
    upload: (file, body) => request(fileUrl(file), 'PUT', { headers: { 'Content-Type': 'application/gzip', 'If-None-Match': '*' }, body, accepted: [412] }),
    delete: file => request(fileUrl(file), 'DELETE', { accepted: [200, 204, 404] }),
    async ensureUsageFolder() {
      await this.ensureFolder();
      await request(usageDirectory, 'MKCOL', { accepted: [405] });
    },
    async listUsage() {
      const result = await request(usageDirectory, 'PROPFIND', { headers: { Depth: '1', 'Content-Type': 'application/xml' }, body: PROP_BODY, limit: XML_MAX_BYTES, accepted: [404] });
      return result === 404 ? [] : parseWebdavUsageListing(result.toString('utf8'), usageDirectory);
    },
    downloadUsage: file => request(usageFileUrl(file), 'GET', { limit: USAGE_ARCHIVE_MAX_BYTES }),
    uploadUsage: (file, body) => request(usageFileUrl(file), 'PUT', { headers: { 'Content-Type': 'application/gzip' }, body }),
    deleteUsage: file => request(usageFileUrl(file), 'DELETE', { accepted: [200, 204, 404] })
  };
}
