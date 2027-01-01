// A minimal test wallet. ThunderID does all the issuing and verifying.
// This only plays the phone's part, so the flow can be tested without one.
import crypto from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

const CREDENTIAL = 'civic-volunteer-credential';
const CHECK = 'civic-volunteer-check';
// Heidi's own public client settings.
const CLIENT_ID = 'c3ce7a6c-2bbb-4abe-909c-41bc9463d3c5';
const REDIRECT = 'ch.ubique.funke://issuance';

const encode = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const decode = (text) => JSON.parse(Buffer.from(text, 'base64url'));
const sha256 = (data) => crypto.createHash('sha256').update(data).digest();
const newKey = () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const sign = (header, payload, key) => {
  const input = `${encode(header)}.${encode(payload)}`;
  return `${input}.${crypto.sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
};
const now = () => Math.floor(Date.now() / 1000);

// Sends the path exactly as given. fetch() would tidy it up and hide bypass attempts.
export function request(base, method, path, { headers = {}, json, form, ca } = {}) {
  const url = new URL(base);
  const body = json ? JSON.stringify(json) : form ? new URLSearchParams(form).toString() : undefined;
  if (json) headers = { 'content-type': 'application/json', ...headers };
  if (form) headers = { 'content-type': 'application/x-www-form-urlencoded', ...headers };
  if (body) headers = { ...headers, 'content-length': Buffer.byteLength(body) };
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).request(
      { hostname: url.hostname, port: url.port, method, path, headers, ca, timeout: 15_000 }, (res) => {
        let text = '';
        res.on('data', (chunk) => { text += chunk; });
        res.on('end', () => {
          let data;
          try { data = JSON.parse(text); } catch { /* not JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, text, data });
        });
      });
    req.on('timeout', () => req.destroy(new Error(`Timed out: ${method} ${path.split('?')[0]}`)));
    req.on('error', reject);
    req.end(body);
  });
}

// Signs the student in the way Heidi does, and returns an access token.
// Extra headers, such as Host, are sent with every step.
export async function signIn(base, username, password, headers = {}) {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: CREDENTIAL, state: 'test',
    code_challenge: sha256(verifier).toString('base64url'), code_challenge_method: 'S256',
  });
  const start = await request(base, 'GET', `/oauth2/authorize?${query}`, { headers });
  if (start.status !== 302) throw new Error(`Sign-in did not start: HTTP ${start.status}`);
  const params = new URL(start.headers.location).searchParams;
  if (params.get('error')) throw new Error(`Sign-in refused: ${params.get('error_description')}`);

  const form = await request(base, 'POST', '/flow/execute', { headers, json: { executionId: params.get('executionId') } });
  const done = await request(base, 'POST', '/flow/execute', {
    headers, json: {
      executionId: form.data.executionId, challengeToken: form.data.challengeToken,
      action: form.data.data.actions[0].ref, inputs: { username, password },
    },
  });
  if (!done.data?.assertion) throw new Error('Sign-in failed. Check STUDENT_PASSWORD in thunderid/civictrust.env.');

  const callback = await request(base, 'POST', '/oauth2/auth/callback',
    { headers, json: { authId: params.get('authId'), assertion: done.data.assertion } });
  const token = await request(base, 'POST', '/oauth2/token', {
    headers, form: {
      grant_type: 'authorization_code', code: new URL(callback.data.redirect_uri).searchParams.get('code'),
      redirect_uri: REDIRECT, client_id: CLIENT_ID, code_verifier: verifier,
    },
  });
  if (!token.data?.access_token) throw new Error(`No access token: HTTP ${token.status}`);
  return token.data.access_token;
}

// Asks ThunderID to issue the credential to a new wallet key.
export async function receive(base, accessToken) {
  const { privateKey, publicKey } = newKey();
  const metadata = (await request(base, 'GET', '/.well-known/openid-credential-issuer')).data;
  const nonce = (await request(base, 'POST', '/openid4vci/nonce')).data.c_nonce;
  const proof = sign({ typ: 'openid4vci-proof+jwt', alg: 'ES256', jwk: publicKey.export({ format: 'jwk' }) },
    { aud: metadata.credential_issuer, iat: now(), nonce, iss: CLIENT_ID }, privateKey);
  const answer = await request(base, 'POST', '/openid4vci/credential', {
    json: { credential_configuration_id: CREDENTIAL, proofs: { jwt: [proof] } },
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const credential = answer.data?.credentials?.[0]?.credential;
  if (!credential) throw new Error(`No credential issued: HTTP ${answer.status} ${answer.text.slice(0, 200)}`);

  const [jwt, ...disclosures] = credential.split('~').filter(Boolean);
  return {
    jwt, privateKey, issuer: metadata.credential_issuer, disclosures,
    payload: decode(jwt.split('.')[1]),
    claims: Object.fromEntries(disclosures.map((text) => decode(text).slice(1))),
  };
}

// Encrypts the wallet's answer for the verifier (ECDH-ES with A128GCM).
function encrypt(payload, jwk) {
  const ephemeral = newKey();
  const shared = crypto.diffieHellman({
    privateKey: ephemeral.privateKey, publicKey: crypto.createPublicKey({ key: jwk, format: 'jwk' }),
  });
  const uint32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const key = sha256(Buffer.concat([uint32(1), shared, uint32(7), Buffer.from('A128GCM'), uint32(0), uint32(0), uint32(128)]))
    .subarray(0, 16);
  const header = encode({ alg: 'ECDH-ES', enc: 'A128GCM', kid: jwk.kid, epk: ephemeral.publicKey.export({ format: 'jwk' }) });
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-128-gcm', key, iv).setAAD(Buffer.from(header));
  const text = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
  return [header, '', iv.toString('base64url'), text.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
}

// Shows chosen claims to the verifier and returns the verifier's result.
// The verifier's own steps (start and status) use ThunderID directly, as they will on its server.
export async function present({ base, direct, ca }, credential, names, { edit, privateKey = credential.privateKey } = {}) {
  const session = (await request(direct, 'POST', '/openid4vp/initiate', { json: { definition_id: CHECK }, ca })).data;
  const requestUri = new URL(new URL(session.wallet_url.replace('openid4vp://', 'https://wallet/')).searchParams.get('request_uri'));
  const asked = decode((await request(base, 'GET', requestUri.pathname + requestUri.search)).text.split('.')[1]);

  const shown = credential.disclosures.filter((text) => names.includes(decode(text)[1]))
    .map((text) => (edit ? encode(edit(decode(text))) : text));
  const presentation = [credential.jwt, ...shown, ''].join('~');
  const binding = sign({ typ: 'kb+jwt', alg: 'ES256' },
    { iat: now(), aud: asked.client_id, nonce: asked.nonce, sd_hash: sha256(presentation).toString('base64url') }, privateKey);
  const responseUri = new URL(asked.response_uri);
  await request(base, 'POST', responseUri.pathname + responseUri.search, {
    form: {
      response: encrypt({ vp_token: { [CHECK]: [presentation + binding] }, state: asked.state }, asked.client_metadata.jwks.keys[0]),
      state: asked.state,
    },
  });
  const result = (await request(direct, 'GET', session.status_url, { ca })).data;
  return {
    status: result.status, error: result.error,
    claims: result.result_token && decode(result.result_token.split('.')[1]).verified_claims,
  };
}
