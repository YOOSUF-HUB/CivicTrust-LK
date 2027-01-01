// Checks the proxy's rules on their own. ThunderID does not need to be running.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createProxy } from '../proxy/server.mjs';
import { request } from './wallet.mjs';
import { EDIT_ATTEMPTS } from './edit-attempts.mjs';

const seen = [];
let upstream; let proxy; let base;
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

before(async () => {
  upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => { seen.push({ method: req.method, url: req.url, headers: req.headers, body }); res.setHeader('x-from', 'thunderid'); res.end('{}'); });
  });
  proxy = createProxy({ target: `http://127.0.0.1:${await listen(upstream)}` });
  base = `http://127.0.0.1:${await listen(proxy)}`;
});
after(() => { for (const server of [proxy, upstream]) { server.close(); server.closeAllConnections(); } });

const raw = (text) => new Promise((resolve, reject) => {
  let answer = '';
  const socket = net.connect(new URL(base).port, '127.0.0.1', () => socket.write(text));
  socket.on('data', (data) => { answer += data; }).on('close', () => resolve(answer)).on('error', reject);
  socket.setTimeout(1000, () => socket.destroy());
});

test('forwards the routes the wallet and sign-in page need, unchanged', async () => {
  for (const [method, path] of [
    ['GET', '/.well-known/openid-credential-issuer'], ['GET', '/.well-known/oauth-authorization-server'],
    ['GET', '/oauth2/authorize?client_id=a&scope=b%20c'], ['POST', '/oauth2/token'], ['GET', '/gate/signin?x=1'],
    ['GET', '/gate/assets/index-Ab_1.js'], ['POST', '/flow/execute'], ['GET', '/i18n/languages/en-US/translations/resolve'],
    ['GET', '/openid4vci/credential-offer/Ab_-1'], ['POST', '/openid4vci/nonce'], ['POST', '/openid4vci/credential'],
    ['GET', '/openid4vp/request?state=x'], ['POST', '/openid4vp/response?state=x'],
  ]) {
    const answer = await request(base, method, path, method === 'POST' ? { json: { hello: 'world' } } : {});
    assert.equal(answer.status, 200, path);
    assert.equal(answer.headers['x-from'], 'thunderid');
    const last = seen.at(-1);
    assert.deepEqual([last.method, last.url, last.body], [method, path, method === 'POST' ? '{"hello":"world"}' : '']);
  }
});

test('refuses every way of writing a profile edit', async () => {
  const before = seen.length;
  for (const [method, path] of EDIT_ATTEMPTS) {
    const answer = await request(base, method, path, { json: { attributes: {} } });
    assert.equal(answer.status, 403, `${method} ${path}`);
  }
  assert.equal(seen.length, before, 'nothing reached ThunderID');
});

test('refuses admin, Console, sign-up and verifier-side routes', async () => {
  const before = seen.length;
  for (const [method, path] of [
    ['GET', '/'], ['GET', '/console'], ['GET', '/users'], ['POST', '/users'], ['POST', '/import'], ['POST', '/export'],
    ['GET', '/applications'], ['POST', '/mcp'], ['POST', '/oauth2/dcr/register'], ['GET', '/register/passkey/start'],
    ['GET', '/openid4vci/offer'], ['POST', '/openid4vp/initiate'], ['GET', '/openid4vp/status/abc'],
    ['PUT', '/openid4vci/credential-configurations/x'], ['GET', '/server-config'],
    ['PUT', '/flow/execute'], ['DELETE', '/oauth2/token'], ['GET', '/gatekeeper'],
  ]) assert.equal((await request(base, method, path)).status, 403, `${method} ${path}`);
  assert.equal(seen.length, before, 'nothing reached ThunderID');
});

test('drops headers that could change the request', async () => {
  await request(base, 'POST', '/flow/execute', {
    json: {}, headers: {
      'X-HTTP-Method-Override': 'PUT', 'X-Original-URL': '/users/me', 'X-Rewrite-URL': '/users/me', 'Direct-Auth-Secret': 'x',
      authorization: 'Bearer kept',
    },
  });
  const { headers } = seen.at(-1);
  for (const name of ['x-http-method-override', 'x-original-url', 'x-rewrite-url', 'direct-auth-secret']) assert.equal(headers[name], undefined, name);
  assert.equal(headers.authorization, 'Bearer kept');
});

test('a request hidden inside another never reaches ThunderID', async () => {
  const hidden = 'PUT /users/me HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\n{}';
  const before = seen.length;
  await raw(`POST /flow/execute HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n${hidden}`);
  await raw(`POST /flow/execute HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\n{}${hidden}`);
  await raw(`PUT http://x/users/me HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\n\r\n{}`);
  await raw(`GET /gate HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n${hidden}`);
  await raw('CONNECT localhost:8090 HTTP/1.1\r\nHost: localhost:8090\r\n\r\n');
  for (const { method, url } of seen.slice(before)) assert.ok(!url.includes('users') && method !== 'PUT', `${method} ${url}`);
});

test('refuses a very large body', async () => {
  const answer = await request(base, 'POST', '/flow/execute', { json: { a: 'x'.repeat(1024 * 1024 + 1) } }).catch(() => ({ status: 'closed' }));
  assert.ok([413, 'closed'].includes(answer.status), String(answer.status));
});

// Requests from the tunnel carry the public address as their Host, while ThunderID's
// certificate is only for localhost.
test('works with a public Host over HTTPS, and still checks the certificate', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'civictrust-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const certificateFor = (name) => {
    const [key, cert] = ['key', 'cert'].map((kind) => path.join(dir, `${name}.${kind}`));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', `/CN=${name}`,
      '-addext', `subjectAltName=DNS:${name}`, '-keyout', key, '-out', cert], { stdio: 'pipe' });
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  };
  const host = 'example-tunnel.trycloudflare.com';
  const [local, other] = [certificateFor('localhost'), certificateFor('other.example')];

  const askThrough = async (served, trusted) => {
    const hosts = [];
    const secure = https.createServer(served, (req, res) => { hosts.push(req.headers.host); res.end('{}'); });
    const door = createProxy({ target: `https://localhost:${await listen(secure)}`, ca: trusted.cert });
    const url = `http://127.0.0.1:${await listen(door)}`;
    t.after(() => { for (const server of [door, secure]) { server.close(); server.closeAllConnections(); } });
    const { status } = await request(url, 'GET', '/oauth2/authorize?client_id=a', { headers: { host } });
    const blocked = (await request(url, 'PUT', '/users/me', { json: {}, headers: { host } })).status;
    return { status, blocked, hosts };
  };
  assert.deepEqual(await askThrough(local, local), { status: 200, blocked: 403, hosts: [host] }, 'Host is passed on unchanged');
  assert.deepEqual(await askThrough(other, other), { status: 502, blocked: 403, hosts: [] }, 'a certificate for another name is refused');
  assert.deepEqual(await askThrough(local, other), { status: 502, blocked: 403, hosts: [] }, 'an untrusted certificate is refused');
});

test('answers 502 when ThunderID is down', async () => {
  const lonely = createProxy({ target: 'http://127.0.0.1:1' });
  const port = await listen(lonely);
  assert.equal((await request(`http://127.0.0.1:${port}`, 'GET', '/oauth2/jwks')).status, 502);
  lonely.close();
});
