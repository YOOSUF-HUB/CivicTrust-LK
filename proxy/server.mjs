// The only door between the internet and ThunderID.
//
// ThunderID lets a signed-in student edit their own record, which would let them
// forge a validly signed credential. This proxy forwards only the routes that the
// wallet and the sign-in page need. Everything else is refused, including the
// admin API and every route under /users.
import http from 'node:http';
import https from 'node:https';

const MAX_BODY_BYTES = 1024 * 1024;

const ALLOWED = [
  // Discovery
  ['GET', /^\/\.well-known\/(openid-credential-issuer|oauth-authorization-server|openid-configuration)$/],
  // Sign-in
  ['GET', /^\/oauth2\/(authorize|jwks)$/],
  ['POST', /^\/oauth2\/(par|token|auth\/callback)$/],
  ['GET', /^\/gate(\/[A-Za-z0-9._\/-]*)?$/],
  ['GET', /^\/flow\/meta$/],
  ['POST', /^\/flow\/execute$/],
  ['GET', /^\/design\/resolve$/],
  ['GET', /^\/i18n\/languages\/[A-Za-z0-9-]+\/translations\/resolve$/],
  // Receiving a credential (OpenID4VCI)
  ['GET', /^\/openid4vci\/credential-offer\/[A-Za-z0-9_-]+$/],
  ['POST', /^\/openid4vci\/(nonce|credential)$/],
  // Presenting a credential (OpenID4VP)
  ['GET', /^\/openid4vp\/request$/],
  ['POST', /^\/openid4vp\/response$/],
];

// Headers that end at each hop, or that could change what ThunderID thinks was asked.
const DROPPED_REQUEST_HEADERS = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection',
  'te', 'trailer', 'transfer-encoding', 'upgrade', 'expect',
  'x-http-method-override', 'x-http-method', 'x-method-override',
  'x-original-url', 'x-rewrite-url', 'direct-auth-secret',
]);
const DROPPED_RESPONSE_HEADERS = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade']);

// The path is judged exactly as it was sent. It is never decoded or tidied up, so
// there is no second reading of it for ThunderID to disagree with.
export function isAllowed(method, url) {
  const path = url.split('?', 1)[0];
  if (path.includes('//') || path.split('/').some((part) => part === '.' || part === '..')) return false;
  return ALLOWED.some(([allowedMethod, pattern]) => method === allowedMethod && pattern.test(path));
}

const without = (headers, dropped) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !dropped.has(name)));

const reply = (res, status, error) => {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, { 'content-type': 'application/json', connection: 'close' });
  res.end(JSON.stringify({ error }));
};

// target: ThunderID's local address. ca: its self-signed certificate.
export function createProxy({ target, ca, log = () => {} }) {
  const upstream = new URL(target);
  const client = upstream.protocol === 'https:' ? https : http;

  return http.createServer((req, res) => {
    // Query strings can hold sign-in codes, so only the path is logged.
    const path = req.url.split('?', 1)[0].slice(0, 200);
    res.on('finish', () => log(`${res.statusCode} ${req.method} ${path}`));

    if (!isAllowed(req.method, req.url)) return reply(res, 403, 'not_allowed');
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return reply(res, 413, 'too_large');

    const headers = without(req.headers, DROPPED_REQUEST_HEADERS);
    // Without a length, the body is re-chunked by Node rather than copied as framed.
    const forward = client.request({
      hostname: upstream.hostname, port: upstream.port, ca,
      // Check the certificate against ThunderID's own name. Otherwise Node uses the
      // Host header, which holds the public address, and refuses the connection.
      servername: upstream.hostname,
      method: req.method, path: req.url, headers, timeout: 30_000,
    }, (answer) => {
      res.writeHead(answer.statusCode, without(answer.headers, DROPPED_RESPONSE_HEADERS));
      answer.pipe(res);
      answer.on('error', () => res.destroy());
    });
    forward.on('timeout', () => forward.destroy(new Error('timeout')));
    forward.on('error', () => reply(res, 502, 'thunderid_unavailable'));
    res.on('close', () => forward.destroy());

    let received = 0;
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > MAX_BODY_BYTES) { forward.destroy(); reply(res, 413, 'too_large'); }
    });
    req.pipe(forward);
  });
}
