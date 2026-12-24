import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  createS3Client,
  encodeRfc3986,
  encodeS3Path,
  parseS3Listing,
  parseS3ListObjectsXml,
  parseS3UsageListing,
  s3Endpoint,
  signS3Request,
  SNAPSHOT_MAX_BYTES,
  USAGE_ARCHIVE_MAX_BYTES
} from '../lib/s3-client.mjs';

const SNAPSHOT_FILE = `agy-v1-${'a'.repeat(64)}-workstation.json.gz`;
const SNAPSHOT_FILE_2 = `agy-v1-${'b'.repeat(64)}-laptop.json.gz`;
const USAGE_FILE = 'agy-usage-v1-device-alpha.json.gz';
const CREDS = { accessKeyId: 'test-access-key', secretAccessKey: 'test-secret-key' };

const listXml = (items = [], { truncated = false, nextToken = '' } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
  <Name>my-bucket</Name>
  <IsTruncated>${truncated ? 'true' : 'false'}</IsTruncated>
  ${nextToken ? `<NextContinuationToken>${nextToken}</NextContinuationToken>` : ''}
  ${items.map(({ key, size = 12, lastModified = '2026-12-20T05:00:00.000Z' }) =>
    `<Contents><Key>${key}</Key><LastModified>${lastModified}</LastModified><Size>${size}</Size></Contents>`
  ).join('')}
</ListBucketResult>`;

async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

const rejectsCode = (promise, code) => assert.rejects(promise, { code });

test('AWS SigV4 reference vector matches canonical request, string to sign, signature, and Authorization header', () => {
  const signed = signS3Request({
    method: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/test.txt',
    region: 'us-east-1',
    service: 's3',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    headers: { Range: 'bytes=0-9' },
    now: new Date('2013-05-24T00:00:00Z')
  });

  const expectedCanonical = [
    'GET',
    '/test.txt',
    '',
    'host:examplebucket.s3.amazonaws.com',
    'range:bytes=0-9',
    'x-amz-content-sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    'x-amz-date:20130524T000000Z',
    '',
    'host;range;x-amz-content-sha256;x-amz-date',
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  ].join('\n');

  const expectedStringToSign = [
    'AWS4-HMAC-SHA256',
    '20130524T000000Z',
    '20130524/us-east-1/s3/aws4_request',
    '7344ae5b7ee6c3e7e6b0fe0640412a37625d1fbfff95c48bbb2dc43964946972'
  ].join('\n');

  const expectedSignature = 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41';

  assert.equal(signed.canonicalRequest, expectedCanonical);
  assert.equal(signed.stringToSign, expectedStringToSign);
  assert.equal(signed.signature, expectedSignature);
  assert.equal(
    signed.authorization,
    `AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=${expectedSignature}`
  );
  assert.equal(signed.headers.Authorization, signed.authorization);
  assert.equal(signed.headers['x-amz-date'], '20130524T000000Z');
  assert.equal(signed.headers['x-amz-content-sha256'], 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(signed.headers.host, undefined);
  assert.equal(signed.headers.Host, undefined);
});

test('SigV4 encodes RFC 3986 reserved characters without double-encoding spaces and sorts query parameters', () => {
  assert.equal(encodeRfc3986("a b!'()*"), 'a%20b%21%27%28%29%2A');
  assert.equal(encodeS3Path('dir/my file (1).json.gz'), 'dir/my%20file%20%281%29.json.gz');

  const signed = signS3Request({
    method: 'GET',
    url: 'https://r2.example.com/my-bucket/?prefix=a%20b%21%27%28%29%2A/&max-keys=1&list-type=2',
    region: 'auto',
    ...CREDS,
    now: new Date('2026-12-21T00:00:00Z')
  });
  const lines = signed.canonicalRequest.split('\n');
  assert.equal(lines[1], '/my-bucket/');
  assert.equal(lines[2], 'list-type=2&max-keys=1&prefix=a%20b%21%27%28%29%2A%2F');
});

test('s3Endpoint normalizes path-style, virtual-hosted-style, basePath, and prefix, and rejects invalid inputs', () => {
  const r2 = s3Endpoint({ endpoint: 'https://ACCOUNT.r2.cloudflarestorage.com', bucket: 'my-bucket', prefix: 'agy sync/prod' });
  assert.equal(r2.region, 'auto');
  assert.equal(r2.pathStyle, true);
  assert.equal(r2.origin, 'https://account.r2.cloudflarestorage.com');
  assert.equal(r2.keyScope, 's3|https://account.r2.cloudflarestorage.com|my-bucket');
  assert.equal(r2.prefix, 'agy sync/prod/');
  assert.equal(r2.usagePrefix, 'agy sync/prod/usage/');
  assert.equal(
    r2.objectUrl(`${r2.prefix}${SNAPSHOT_FILE}`).href,
    `https://account.r2.cloudflarestorage.com/my-bucket/agy%20sync/prod/${SNAPSHOT_FILE}`
  );
  assert.equal(
    r2.bucketUrl({ prefix: r2.prefix, 'list-type': '2' }).search,
    '?list-type=2&prefix=agy%20sync%2Fprod%2F'
  );

  const aws = s3Endpoint({ endpoint: 'https://s3.us-west-2.amazonaws.com', bucket: 'prod.bucket-1', region: 'US-WEST-2', prefix: '', pathStyle: false });
  assert.equal(aws.region, 'us-west-2');
  assert.equal(aws.prefix, '');
  assert.equal(aws.usagePrefix, 'usage/');
  assert.equal(aws.bucketUrl({ 'list-type': '2' }).href, 'https://prod.bucket-1.s3.us-west-2.amazonaws.com/?list-type=2');
  assert.equal(aws.objectUrl(SNAPSHOT_FILE).href, `https://prod.bucket-1.s3.us-west-2.amazonaws.com/${SNAPSHOT_FILE}`);

  const withBase = s3Endpoint({ endpoint: 'http://minio.local:9000/s3api', bucket: 'backup-bucket', prefix: '/team/app/' });
  assert.equal(withBase.objectUrl(`${withBase.prefix}${SNAPSHOT_FILE}`).href, `http://minio.local:9000/s3api/backup-bucket/team/app/${SNAPSHOT_FILE}`);

  const badEndpoints = [
    { endpoint: 'ftp://s3.example.com', bucket: 'valid-bucket' },
    { endpoint: 'https://user:pass@s3.example.com', bucket: 'valid-bucket' },
    { endpoint: 'https://s3.example.com?token=1', bucket: 'valid-bucket' },
    { endpoint: 'https://s3.example.com#frag', bucket: 'valid-bucket' },
    { endpoint: 'https://s3.example.com\\bad', bucket: 'valid-bucket' },
    { endpoint: 'https://s3.example.com', bucket: 'AB' },
    { endpoint: 'https://s3.example.com', bucket: 'bad..bucket' },
    { endpoint: 'https://s3.example.com', bucket: '192.168.1.1' },
    { endpoint: 'https://s3.example.com', bucket: 'valid-bucket', region: 'bad region!' },
    { endpoint: 'https://s3.example.com', bucket: 'valid-bucket', prefix: '../escape' },
    { endpoint: 'https://s3.example.com', bucket: 'valid-bucket', prefix: 'a/%2e%2e/b' },
    { endpoint: 'https://s3.example.com', bucket: 'valid-bucket', prefix: 'a/b/c/d/e/f/g/h/i' },
    { endpoint: 'http://127.0.0.1:9000', bucket: 'valid-bucket', pathStyle: false },
    { endpoint: 'http://localhost:9000', bucket: 'valid-bucket', pathStyle: false },
    { endpoint: 'http://[::1]:9000', bucket: 'valid-bucket', pathStyle: false },
    { endpoint: 'https://s3.example.com', bucket: 'valid-bucket', pathStyle: 'true' }
  ];
  for (const cfg of badEndpoints) {
    assert.throws(() => s3Endpoint(cfg), { code: 'webdavEndpoint' }, JSON.stringify(cfg));
  }
});

test('loopback S3 server exercises all 11 storage methods, SigV4 headers, pagination, 412 duplicate, and 404 delete', async t => {
  const store = new Map();
  const requests = [];
  const origin = await serve(t, (req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url, origin);
      requests.push({
        method: req.method,
        pathname: url.pathname,
        searchParams: Object.fromEntries(url.searchParams.entries()),
        auth: req.headers.authorization || '',
        amzDate: req.headers['x-amz-date'] || '',
        sha256: req.headers['x-amz-content-sha256'] || '',
        ifNoneMatch: req.headers['if-none-match'] || '',
        contentType: req.headers['content-type'] || ''
      });

      if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const prefix = url.searchParams.get('prefix') || '';
        const token = url.searchParams.get('continuation-token') || '';
        if (prefix === 'sync/' && url.searchParams.get('max-keys') !== '1') {
          if (!token) {
            res.writeHead(200, { 'Content-Type': 'application/xml' }).end(listXml([
              { key: `sync/${SNAPSHOT_FILE}`, size: 10, lastModified: '2026-12-20T05:00:00.000Z' },
              { key: `sync/nested/${SNAPSHOT_FILE_2}`, size: 10 }
            ], { truncated: true, nextToken: 'page-2' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/xml' }).end(listXml([
            { key: `sync/${SNAPSHOT_FILE_2}`, size: 11, lastModified: '2026-12-21T05:00:00.000Z' }
          ]));
          return;
        }
        const items = [...store.entries()]
          .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
          .map(([key, value]) => ({ key, size: value.length, lastModified: '2026-12-21T06:00:00.000Z' }));
        res.writeHead(200, { 'Content-Type': 'application/xml' }).end(listXml(items));
        return;
      }

      const key = decodeURIComponent(url.pathname.replace(/^\/my-bucket\//, ''));
      if (req.method === 'PUT') {
        if (req.headers['if-none-match'] === '*' && store.has(key)) {
          res.writeHead(412).end();
          return;
        }
        store.set(key, body);
        res.writeHead(200).end();
        return;
      }
      if (req.method === 'GET') {
        const data = store.get(key);
        if (!data) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'Content-Type': 'application/gzip' }).end(data);
        return;
      }
      if (req.method === 'DELETE') {
        if (!store.delete(key)) { res.writeHead(404).end(); return; }
        res.writeHead(204).end();
        return;
      }
      res.writeHead(400).end();
    });
  });

  const endpoint = s3Endpoint({ endpoint: origin, bucket: 'my-bucket', region: 'auto', prefix: 'sync' });
  const client = createS3Client(endpoint, { ...CREDS, now: () => new Date('2026-12-21T06:00:00Z') });

  await client.test();
  await client.ensureFolder();
  await client.ensureUsageFolder();

  const listed = await client.list();
  assert.deepEqual(listed, [
    { file: SNAPSHOT_FILE_2, fingerprint: 'b'.repeat(64), device: 'laptop', bytes: 11, timestamp: Date.parse('2026-12-21T05:00:00.000Z') },
    { file: SNAPSHOT_FILE, fingerprint: 'a'.repeat(64), device: 'workstation', bytes: 10, timestamp: Date.parse('2026-12-20T05:00:00.000Z') }
  ]);

  assert.equal(await client.upload(SNAPSHOT_FILE, Buffer.from('snap-bytes')), 200);
  assert.equal(await client.upload(SNAPSHOT_FILE, Buffer.from('snap-dup')), 412);
  assert.equal((await client.download(SNAPSHOT_FILE)).toString(), 'snap-bytes');
  assert.equal(await client.delete(SNAPSHOT_FILE), 204);
  assert.equal(await client.delete(SNAPSHOT_FILE), 404);

  assert.equal(await client.uploadUsage(USAGE_FILE, Buffer.from('usage-v1')), 200);
  assert.equal(await client.uploadUsage(USAGE_FILE, Buffer.from('usage-v2')), 200);
  const usageRows = await client.listUsage();
  assert.deepEqual(usageRows, [
    { file: USAGE_FILE, deviceId: 'device-alpha', bytes: 8, timestamp: Date.parse('2026-12-21T06:00:00.000Z') }
  ]);
  assert.equal((await client.downloadUsage(USAGE_FILE)).toString(), 'usage-v2');
  assert.equal(await client.deleteUsage(USAGE_FILE), 204);
  assert.equal(await client.deleteUsage(USAGE_FILE), 404);

  for (const r of requests) {
    assert.match(r.auth, /^AWS4-HMAC-SHA256 Credential=test-access-key\/20261221\/auto\/s3\/aws4_request, /);
    assert.equal(r.amzDate, '20261221T060000Z');
    assert.match(r.sha256, /^[0-9a-f]{64}$/);
  }
  const snapPut = requests.find(r => r.method === 'PUT' && r.pathname === `/my-bucket/sync/${SNAPSHOT_FILE}`);
  assert.equal(snapPut.ifNoneMatch, '*');
  assert.equal(snapPut.contentType, 'application/gzip');
});

test('XML parser rejects XXE/DTD/malformed XML, ignores foreign/nested keys, and enforces item caps', () => {
  for (const bad of [
    '<!DOCTYPE ListBucketResult SYSTEM "https://evil.example/a"><ListBucketResult/>',
    '<!ENTITY xxe "boom"><ListBucketResult/>',
    '<WrongRoot></WrongRoot>',
    '<ListBucketResult><Contents></ListBucketResult>',
    'not-xml'
  ]) {
    assert.throws(() => parseS3ListObjectsXml(bad), { code: 'webdavXml' }, bad);
  }

  const parsed = listXml([
    { key: `other/${SNAPSHOT_FILE}` },
    { key: `sync/sub/${SNAPSHOT_FILE}` },
    { key: `sync/${SNAPSHOT_FILE} ` },
    { key: `sync/../${SNAPSHOT_FILE}` },
    { key: `sync/${SNAPSHOT_FILE}`, size: 99, lastModified: '2026-12-20T01:00:00Z' },
    { key: `sync/usage/${USAGE_FILE}`, size: 42, lastModified: '2026-12-20T02:00:00Z' },
    { key: `sync/usage/nested/${USAGE_FILE}`, size: 42 }
  ]).replace('</ListBucketResult>', '  <CommonPrefixes><Prefix>sync/usage/</Prefix></CommonPrefixes>\n</ListBucketResult>');
  assert.deepEqual(parseS3Listing(parsed, 'sync/'), [
    { file: SNAPSHOT_FILE, fingerprint: 'a'.repeat(64), device: 'workstation', bytes: 99, timestamp: Date.parse('2026-12-20T01:00:00Z') }
  ]);
  assert.deepEqual(parseS3UsageListing(parsed, 'sync/usage/'), [
    { file: USAGE_FILE, deviceId: 'device-alpha', bytes: 42, timestamp: Date.parse('2026-12-20T02:00:00Z') }
  ]);

  const tooMany = listXml(Array.from({ length: 502 }, (_, i) => ({ key: `sync/file-${i}` })));
  assert.throws(() => parseS3ListObjectsXml(tooMany), { code: 'webdavLimit' });
});

test('security guards: redirects, auth errors, NoSuchBucket, invalid filenames, and streaming size limits', async t => {
  const missingCreds = createS3Client(s3Endpoint({ endpoint: 'https://s3.example.com', bucket: 'my-bucket' }), {});
  await rejectsCode(missingCreds.test(), 'webdavAuth');

  const valid = s3Endpoint({ endpoint: 'https://s3.example.com', bucket: 'my-bucket', prefix: 'sync' });
  const badFileClient = createS3Client(valid, CREDS);
  assert.throws(() => badFileClient.download('../secret.txt'), { code: 'webdavSnapshot' });
  assert.throws(() => badFileClient.upload('not-a-snapshot.gz', Buffer.from('x')), { code: 'webdavSnapshot' });
  assert.throws(() => badFileClient.downloadUsage('../bad.gz'), { code: 'webdavSnapshot' });

  let mode = 'redirect';
  const origin = await serve(t, (req, res) => {
    req.resume();
    if (mode === 'redirect') {
      res.writeHead(307, { Location: 'https://evil.example/leak' }).end();
    } else if (mode === 'auth') {
      res.writeHead(403).end('<Error><Code>AccessDenied</Code></Error>');
    } else if (mode === 'nosuchbucket') {
      res.writeHead(404).end('<Error><Code>NoSuchBucket</Code></Error>');
    } else if (mode === 'xml-limit') {
      res.writeHead(200).end(Buffer.alloc(2 * 1024 * 1024 + 1));
    } else if (mode === 'snap-cl-limit') {
      res.writeHead(200, { 'Content-Length': SNAPSHOT_MAX_BYTES + 1 }).end();
    } else if (mode === 'snap-stream-limit') {
      res.writeHead(200).end(Buffer.alloc(SNAPSHOT_MAX_BYTES + 1));
    } else if (mode === 'usage-stream-limit') {
      res.writeHead(200).end(Buffer.alloc(USAGE_ARCHIVE_MAX_BYTES + 1));
    } else {
      res.writeHead(500).end();
    }
  });

  const client = createS3Client(s3Endpoint({ endpoint: origin, bucket: 'my-bucket', prefix: 'sync' }), CREDS);
  await rejectsCode(client.download(SNAPSHOT_FILE), 'webdavRedirect');
  mode = 'auth';
  await rejectsCode(client.test(), 'webdavAuth');
  mode = 'nosuchbucket';
  await rejectsCode(client.test(), 'webdavEndpoint');
  mode = 'xml-limit';
  await rejectsCode(client.list(), 'webdavLimit');
  mode = 'snap-cl-limit';
  await rejectsCode(client.download(SNAPSHOT_FILE), 'webdavLimit');
  mode = 'snap-stream-limit';
  await rejectsCode(client.download(SNAPSHOT_FILE), 'webdavLimit');
  mode = 'usage-stream-limit';
  await rejectsCode(client.downloadUsage(USAGE_FILE), 'webdavLimit');
  mode = 'server-error';
  await rejectsCode(client.test(), 'webdavNetwork');
});
