import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { submitLoginCallback } from '../lib/login-callback.mjs';

function makeSession(redirect, overrides = {}) {
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({ redirect_uri: redirect, state: 'test-session+state' });
  return { active: true, mode: 'loopback', authUrl: auth.href, ...overrides };
}

test('loopback callback forwards the original query once without following a redirect', async t => {
  const requests = [];
  const listener = createServer((request, response) => {
    requests.push({ method: request.method, host: request.headers.host, url: request.url });
    response.writeHead(302, { Location: '/done' });
    response.end('Ignored');
  });
  t.after(() => listener.close());
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  const path = '/auth/callback?state=test-session%2Bstate&code=example%2Bcode&scope=profile+email';
  const session = makeSession(`http://localhost:${port}/auth/callback`);

  assert.deepEqual(await submitLoginCallback(session, ` http://127.0.0.1:${port}${path} `), { status: 'sent' });
  assert.deepEqual(requests, [{ method: 'GET', host: `localhost:${port}`, url: path }]);
});

test('loopback callback rejects links that do not match the current sign-in', async t => {
  const redirect = 'http://localhost:43123/auth/callback';
  const session = makeSession(redirect);
  const query = '?state=test-session%2Bstate&code=example-code';
  const cases = {
    'wrong scheme': `https://localhost:43123/auth/callback${query}`,
    'wrong hostname': `http://localhost.example.com:43123/auth/callback${query}`,
    'alternate IPv4 spelling': `http://127.1:43123/auth/callback${query}`,
    'wrong port': `http://localhost:43124/auth/callback${query}`,
    'wrong path': `http://localhost:43123/other${query}`,
    'path with dot segments': `http://localhost:43123/other/../auth/callback${query}`,
    'wrong state': `${redirect}?state=some-other-state&code=example-code`,
    'missing state': `${redirect}?code=example-code`,
    'duplicate state': `${redirect}${query}&state=another-state`,
    'missing code': `${redirect}?state=test-session%2Bstate`,
    'empty code': `${redirect}?state=test-session%2Bstate&code=`,
    'duplicate code': `${redirect}${query}&code=another-code`,
    'fragment': `${redirect}${query}#fragment`,
    'userinfo': `http://localhost:43123@127.0.0.1:43123/auth/callback${query}`
  };
  for (const [name, callback] of Object.entries(cases)) {
    await t.test(name, async () => {
      assert.deepEqual(await submitLoginCallback(session, callback), { status: 'invalid' });
    });
  }
  for (const inactive of [
    { ...session, active: false },
    { ...session, mode: 'authCode' },
    makeSession('https://antigravity.google/oauth-callback'),
    { ...session, authUrl: 'not a URL' }
  ]) {
    assert.deepEqual(await submitLoginCallback(inactive, `${redirect}${query}`), { status: 'inactive' });
  }
});
