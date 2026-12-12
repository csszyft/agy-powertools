import { get } from 'node:http';

function parseLoopbackUrl(value) {
  if (/[\u0000-\u0020\u007f\\#]/.test(value)) return null;
  const address = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d{1,5}(\/[^?]*)/i.exec(value);
  if (!address) return null;
  const url = new URL(value);
  return url.pathname === address[1] ? url : null;
}

function sessionRedirect(session) {
  if (!session?.active || session.mode !== 'loopback') return null;
  const auth = new URL(session.authUrl);
  if (auth.protocol !== 'https:') return null;
  const redirects = auth.searchParams.getAll('redirect_uri');
  const states = auth.searchParams.getAll('state');
  if (redirects.length !== 1 || states.length !== 1 || !states[0]) return null;
  const redirect = parseLoopbackUrl(redirects[0]);
  if (!redirect || redirect.search) return null;
  return { redirect, state: states[0] };
}

// Keep localhost resolution on loopback even if the system resolver is configured differently.
function lookupLocalhost(_hostname, options, callback) {
  const addresses = [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }];
  if (options.all) return callback(null, addresses);
  const { address, family } = addresses[options.family === 6 ? 1 : 0];
  callback(null, address, family);
}

function sendCallback(url) {
  return new Promise(resolve => {
    const request = get(url, {
      agent: false,
      lookup: lookupLocalhost,
      signal: AbortSignal.timeout(5000)
    }, response => {
      const status = response.statusCode;
      response.destroy();
      resolve(status >= 200 && status < 400);
    });
    request.on('error', () => resolve(false));
  });
}

export async function submitLoginCallback(session, pastedUrl) {
  let expected;
  try { expected = sessionRedirect(session); } catch {}
  if (!expected) return { status: 'inactive' };

  let callback;
  try {
    if (typeof pastedUrl === 'string' && pastedUrl.length <= 8192) callback = parseLoopbackUrl(pastedUrl.trim());
  } catch {}
  if (!callback) return { status: 'invalid' };
  const { redirect, state } = expected;
  const params = callback.searchParams;
  const states = params.getAll('state');
  const codeCount = Array.from(params.keys()).filter(key => key === 'code').length;
  if (callback.port !== redirect.port || callback.pathname !== redirect.pathname ||
      states.length !== 1 || states[0] !== state || codeCount !== 1 || params.has('code', '')) {
    return { status: 'invalid' };
  }

  // Use the session's listener address and pass the original query through to the host.
  redirect.search = callback.search;
  try {
    return { status: await sendCallback(redirect) ? 'sent' : 'unreachable' };
  } catch {
    return { status: 'unreachable' };
  }
}
