import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createWebdavClient, parseWebdavListing, parseWebdavUsageListing, SNAPSHOT_MAX_BYTES, webdavEndpoint } from '../lib/webdav-client.mjs';

const file = `agy-v1-${'a'.repeat(64)}-workstation.json.gz`;
const row = href => `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:getcontentlength>12</d:getcontentlength><d:getlastmodified>Wed, 02 Dec 2026 05:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
const xml = body => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${body}</d:multistatus>`;

async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

const rejectsCode = (promise, code) => assert.rejects(promise, { code });

test('normalizes HTTP and HTTPS origins and validates the collection path', () => {
  assert.equal(webdavEndpoint('http://NAS.example:80/dav', '/My folder').directory.href, 'http://nas.example/dav/My%20folder/');
  assert.equal(webdavEndpoint('https://NAS.example:443/dav').origin, 'https://nas.example');
  for (const url of ['ftp://nas.example', 'file:///tmp', 'https://a:b@nas.example', 'https://@nas.example', 'https://nas.example/dav?token=test', 'https://nas.example/a/%2e%2e/b', 'https://nas.example/a%252fb', 'https://nas.example\\dav', 'http:///nas.example']) {
    assert.throws(() => webdavEndpoint(url), { code: 'webdavEndpoint' }, url);
  }
  assert.throws(() => webdavEndpoint('https://nas.example', '../folder'), { code: 'webdavEndpoint' });
});

test('loopback WebDAV uses Basic auth, method-preserving redirects and conditional PUT', async t => {
  const attempts = [];
  const origin = await serve(t, (req, res) => {
    attempts.push({ method: req.method, path: req.url, auth: req.headers.authorization, condition: req.headers['if-none-match'] });
    req.resume();
    if (req.url === '/root/') res.writeHead(307, { Location: '/direct/' }).end();
    else if (req.method === 'PROPFIND') res.writeHead(207).end(xml(req.headers.depth === '1' ? row(`/root/sync/${file}`) : ''));
    else if (req.method === 'MKCOL') res.writeHead(201).end();
    else if (req.method === 'PUT') res.writeHead(201).end();
    else res.writeHead(200).end('snapshot');
  });
  const client = createWebdavClient(webdavEndpoint(`${origin}/root`, 'sync'), { username: 'test', password: 'pass' });
  await client.test();
  await client.ensureFolder();
  assert.deepEqual(await client.list(), [{ file, fingerprint: 'a'.repeat(64), device: 'workstation', bytes: 12, timestamp: Date.parse('2026-12-02T05:00:00Z') }]);
  await client.upload(file, Buffer.from('snapshot'));
  assert.equal((await client.download(file)).toString(), 'snapshot');
  assert.deepEqual(attempts.map(row => row.method), ['PROPFIND', 'PROPFIND', 'MKCOL', 'PROPFIND', 'PUT', 'GET']);
  assert(attempts.every(row => row.auth === 'Basic dGVzdDpwYXNz'));
  assert.equal(attempts[4].condition, '*');
});

test('write redirects and cross-origin redirects are rejected before authorization can be forwarded', async t => {
  let forwarded = 0;
  const destination = await serve(t, (_req, res) => { forwarded++; res.end(); });
  let redirect = { status: 302, location: '/changed' };
  const origin = await serve(t, (req, res) => {
    req.resume();
    if (req.url === '/changed') forwarded++;
    res.writeHead(redirect.status, { Location: redirect.location }).end();
  });
  const client = createWebdavClient(webdavEndpoint(origin, 'sync'), { password: 'local-password' });
  for (const status of [301, 302, 303]) {
    redirect.status = status;
    await rejectsCode(client.upload(file, Buffer.alloc(0)), 'webdavRedirect');
    await rejectsCode(client.ensureFolder(), 'webdavRedirect');
    await rejectsCode(client.list(), 'webdavRedirect');
  }
  redirect = { status: 307, location: destination };
  await rejectsCode(client.download(file), 'webdavRedirect');
  const secure = createWebdavClient(webdavEndpoint('https://nas.example'), {
    fetchImpl: async () => new Response(null, { status: 307, headers: { Location: 'http://nas.example/dav' } })
  });
  await rejectsCode(secure.download(file), 'webdavRedirect');
  assert.equal(forwarded, 0);
});

test('listing rejects DTDs and entities, ignores foreign or traversing hrefs, and caps entries', () => {
  const { directory } = webdavEndpoint('https://nas.example/dav/', 'sync');
  for (const declaration of ['<!DOCTYPE d:multistatus SYSTEM "https://elsewhere.example/a">', '<!ENTITY fox "a">']) {
    assert.throws(() => parseWebdavListing(declaration + xml(''), directory), { code: 'webdavXml' });
  }
  const unusable = [
    `https://evil.example/dav/sync/${file}`, `/other/sync/${file}`, `/dav/sync/sub/${file}`,
    `/dav/sync/bad/../${file}`, `/dav/sync/bad/%2E%2E/${file}`, `/dav/sync/%2f${file}`,
    `/dav/sync/${file}?token=1`, `/dav/sync/${file}/`, `https://@nas.example/dav/sync/${file}`
  ];
  assert.deepEqual(parseWebdavListing(xml(unusable.map(row).join('')), directory), []);
  assert.equal(parseWebdavListing(xml(row(`https://nas.example/dav/sync/${file}`)), directory)[0].file, file);
  assert.equal(parseWebdavListing(xml(row(`/dav/sync/${file}`).replace('200 OK', '404 Not Found')), directory).length, 0);
  assert.throws(() => parseWebdavListing(xml(row(`/dav/sync/${file}`).repeat(502)), directory), { code: 'webdavLimit' });
  assert.throws(() => parseWebdavListing('<d:multistatus><d:response></d:multistatus>', directory), { code: 'webdavXml' });
});

test('streaming XML and snapshot limits work with and without Content-Length', async t => {
  const origin = await serve(t, (req, res) => {
    req.resume();
    if (req.method === 'PROPFIND') res.writeHead(207).write(Buffer.alloc(2 * 1024 * 1024 + 1));
    else if (req.headers.authorization) res.writeHead(200, { 'Content-Length': SNAPSHOT_MAX_BYTES + 1 });
    else res.writeHead(200).write(Buffer.alloc(SNAPSHOT_MAX_BYTES + 1));
    res.end();
  });
  const endpoint = webdavEndpoint(origin);
  const client = createWebdavClient(endpoint);
  await rejectsCode(client.list(), 'webdavLimit');
  await rejectsCode(client.download(file), 'webdavLimit');
  await rejectsCode(createWebdavClient(endpoint, { password: 'password' }).download(file), 'webdavLimit');
});


test('delete and deleteUsage accept 200, 204, 404 and reject invalid filenames before any request', async () => {
  const usageFile = 'agy-usage-v1-office-pc.json.gz';
  const seen = [];
  const statuses = [200, 200, 204, 204, 404, 404];
  const client = createWebdavClient(webdavEndpoint('https://nas.example/dav', 'sync'), {
    fetchImpl: async (url, init) => {
      seen.push([url.pathname, init.method]);
      return new Response(null, { status: statuses.shift() });
    }
  });
  for (const expected of [200, 204, 404]) {
    assert.equal(await client.delete(file), expected);
    assert.equal(await client.deleteUsage(usageFile), expected);
  }
  assert.deepEqual(seen, [
    [`/dav/sync/${file}`, 'DELETE'],
    [`/dav/sync/usage/${usageFile}`, 'DELETE'],
    [`/dav/sync/${file}`, 'DELETE'],
    [`/dav/sync/usage/${usageFile}`, 'DELETE'],
    [`/dav/sync/${file}`, 'DELETE'],
    [`/dav/sync/usage/${usageFile}`, 'DELETE']
  ]);
  const badSnapshotNames = [
    `../${file}`,
    `agy-v1-${'a'.repeat(63)}-workstation.json.gz`,
    `agy-v1-${'a'.repeat(64)}-Workstation.json.gz`,
    `agy-v1-${'a'.repeat(64)}-work_station.json.gz`,
    `agy-v1-${'a'.repeat(64)}-workstation.json`,
    null
  ];
  for (const bad of badSnapshotNames) {
    assert.throws(() => client.delete(bad), { code: 'webdavSnapshot' }, String(bad));
  }
  for (const bad of ['../' + usageFile, 'agy-usage-v1-ab.json.gz', 'agy-usage-v1-.json.gz', 'agy-usage-v2-office-pc.json.gz', 'agy-usage-v1-office-pc.json', null]) {
    assert.throws(() => client.deleteUsage(bad), { code: 'webdavSnapshot' }, String(bad));
    assert.throws(() => client.uploadUsage(bad, Buffer.alloc(0)), { code: 'webdavSnapshot' }, String(bad));
  }
  assert.equal(seen.length, 6);
});

test('usage collection uses its own folder, overwritable PUT, authenticated download and listing', async t => {
  const usageFile = 'agy-usage-v1-office-pc.json.gz';
  const archive = Buffer.from('usage-archive');
  const requests = [];
  let usageListingStatus = 207;
  const origin = await serve(t, (req, res) => {
    requests.push({ method: req.method, path: req.url, headers: req.headers });
    req.resume();
    if (req.method === 'MKCOL') {
      res.writeHead(req.url === '/root/' ? 405 : 201).end();
      return;
    }
    if (req.method === 'PROPFIND' && req.url === '/root/sync/usage/') {
      if (usageListingStatus === 404) res.writeHead(404).end();
      else res.writeHead(207).end(xml(row(`/root/sync/usage/${usageFile}`)));
      return;
    }
    if (req.method === 'PUT') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/gzip' }).end(archive);
      return;
    }
    if (req.method === 'DELETE') {
      res.writeHead(204).end();
      return;
    }
    res.writeHead(404).end();
  });
  const client = createWebdavClient(webdavEndpoint(`${origin}/root`, 'sync'), { username: 'test', password: 'pass' });
  await client.ensureUsageFolder();
  assert.deepEqual(requests.map(item => [item.method, item.path]), [
    ['MKCOL', '/root/sync/'],
    ['MKCOL', '/root/sync/usage/']
  ]);
  assert.deepEqual(await client.listUsage(), [{ file: usageFile, deviceId: 'office-pc', bytes: 12, timestamp: Date.parse('2026-12-02T05:00:00Z') }]);
  usageListingStatus = 404;
  assert.deepEqual(await client.listUsage(), []);
  usageListingStatus = 207;
  assert.equal(await client.uploadUsage(usageFile, archive), 204);
  assert.equal(await client.uploadUsage(usageFile, Buffer.from('replacement')), 204);
  const puts = requests.filter(item => item.method === 'PUT');
  assert.equal(puts.length, 2);
  assert(puts.every(item => item.path === `/root/sync/usage/${usageFile}`));
  assert(puts.every(item => item.headers['if-none-match'] === undefined && item.headers['content-type'] === 'application/gzip'));
  assert.equal((await client.downloadUsage(usageFile)).toString(), archive.toString());
  assert.equal(await client.deleteUsage(usageFile), 204);
  assert(requests.filter(item => item.method !== 'MKCOL').every(item => item.headers.authorization === 'Basic dGVzdDpwYXNz'));
  assert(requests.some(item => item.method === 'GET' && item.path === `/root/sync/usage/${usageFile}`));
  assert(requests.some(item => item.method === 'DELETE' && item.path === `/root/sync/usage/${usageFile}`));
});

test('usage listings reject traversing or foreign hrefs, ignore non-usage names and enforce XML and entry limits', () => {
  const directory = new URL('https://nas.example/dav/sync/usage/');
  const usageFile = 'agy-usage-v1-office-pc.json.gz';
  const parsed = parseWebdavUsageListing(xml(row(`https://nas.example/dav/sync/usage/${usageFile}`)), directory);
  assert.deepEqual(parsed, [{ file: usageFile, deviceId: 'office-pc', bytes: 12, timestamp: Date.parse('2026-12-02T05:00:00Z') }]);
  const unusable = [
    `https://evil.example/dav/sync/usage/${usageFile}`,
    `/other/usage/${usageFile}`,
    `/dav/sync/usage/sub/${usageFile}`,
    `/dav/sync/usage/../usage/${usageFile}`,
    `/dav/sync/usage/%2E%2E/${usageFile}`,
    `/dav/sync/usage/%2f${usageFile}`,
    `/dav/sync/usage/${usageFile}?token=1`,
    `/dav/sync/usage/${usageFile}/`,
    `/dav/sync/usage//${usageFile}`,
    `https://@nas.example/dav/sync/usage/${usageFile}`,
    `//evil.example/dav/sync/usage/${usageFile}`
  ];
  assert.deepEqual(parseWebdavUsageListing(xml(unusable.map(row).join('')), directory), []);
  const invalidNames = [
    'agy-usage-v1-ab.json.gz',
    'agy-usage-v1-.json.gz',
    'agy-usage-v2-office-pc.json.gz',
    'agy-usage-v1-office-pc.json',
    'agy-usage-v1-office pc.json.gz',
    `agy-v1-${'a'.repeat(64)}-workstation.json.gz`
  ];
  assert.deepEqual(parseWebdavUsageListing(xml(invalidNames.map(name => row(`/dav/sync/usage/${name}`)).join('')), directory), []);
  assert.equal(parseWebdavUsageListing(xml(row(`/dav/sync/usage/${usageFile}`).replace('200 OK', '404 Not Found')), directory).length, 0);
  const many = Array.from({ length: 501 }, (_, index) => row(`/dav/sync/usage/agy-usage-v1-device-${String(index).padStart(4, '0')}.json.gz`)).join('');
  assert.throws(() => parseWebdavUsageListing(xml(many), directory), { code: 'webdavLimit' });
  assert.throws(() => parseWebdavUsageListing(' '.repeat(2 * 1024 * 1024 + 1), directory), { code: 'webdavLimit' });
  assert.throws(() => parseWebdavUsageListing('<d:multistatus><d:response></d:multistatus>', directory), { code: 'webdavXml' });
});
