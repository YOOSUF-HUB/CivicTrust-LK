// Checks the whole flow against a running ThunderID. Start it first: node scripts/start.mjs
//
// The first check really edits the fictional student's record, directly on this Mac,
// to prove the proxy is what stops it. The record is always put back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';
import { EDIT_ATTEMPTS } from './edit-attempts.mjs';
import { present, receive, request, signIn } from './wallet.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dir = process.env.CIVICTRUST_THUNDERID_DIR || path.join(root, 'runtime/thunderid');
const direct = `https://localhost:${process.env.CIVICTRUST_THUNDERID_PORT || 8090}`;
const base = `http://127.0.0.1:${process.env.CIVICTRUST_PROXY_PORT || 8091}`;
const ca = fs.readFileSync(path.join(dir, 'config/certs/server.cert'));
const envFile = process.env.CIVICTRUST_ENV_FILE || path.join(root, 'thunderid/civictrust.env');
const password = fs.readFileSync(envFile, 'utf8').match(/^STUDENT_PASSWORD=(.+)$/m)?.[1].trim();

const REQUIRED = ['activity', 'society', 'activity_date'];
const FORGED = 'Forged Activity';
let token; let original;
const headers = () => ({ authorization: `Bearer ${token}` });
const record = async () => (await request(direct, 'GET', '/users/me', { headers: headers(), ca })).data.attributes;
const edit = (attributes) => request(direct, 'PUT', '/users/me', { json: { attributes }, headers: headers(), ca });

before(async () => {
  assert.ok(password, 'Set STUDENT_PASSWORD in thunderid/civictrust.env');
  token = await signIn(base, 'amaya.perera', password);
  original = await record();
  assert.ok(original?.activity, 'the student record has an activity');
  assert.notEqual(original.activity, FORGED, 'the record is still forged from an earlier run. Import the config again');
});

// Requests from the tunnel arrive with this Host, so test with the address in use now.
test('with the public address as Host, sign-in starts and private routes stay blocked', async () => {
  const metadata = (await request(direct, 'GET', '/.well-known/openid-credential-issuer', { ca })).data;
  const { host } = new URL(metadata.credential_issuer);
  assert.doesNotMatch(host, /^(localhost|127\.)/, 'ThunderID has a public address. Start it with scripts/start.mjs');
  assert.ok(await signIn(base, 'amaya.perera', password, { host }), 'the student can sign in');
  for (const [method, route] of [['GET', '/console'], ['GET', '/console/'], ['GET', '/users/me'], ['PUT', '/users/me']]) {
    const answer = await request(base, method, route, { headers: { ...headers(), host } });
    assert.equal(answer.status, 403, `${method} ${route}`);
  }
});

test('control: without the proxy, the student can forge their activity', async () => {
  try {
    assert.equal((await edit({ ...original, activity: FORGED })).status, 200);
    assert.equal((await receive(base, await signIn(base, 'amaya.perera', password))).claims.activity, FORGED);
  } finally {
    await edit(original);
  }
  assert.deepEqual(await record(), original, 'the record was put back');
});

test('through the proxy, every attempt to edit the record is refused', async () => {
  for (const [method, attempt] of EDIT_ATTEMPTS) {
    const answer = await request(base, method, attempt, { json: { attributes: { ...original, activity: FORGED } }, headers: headers() });
    assert.equal(answer.status, 403, `${method} ${attempt}`);
  }
  assert.deepEqual(await record(), original, 'the record is unchanged');
});

test('through the proxy, sign-up and account flows cannot be started', async () => {
  for (const flowType of ['REGISTRATION', 'USER_ONBOARDING', 'ADMINISTRATION', 'RECOVERY']) {
    for (const applicationId of ['civictrust-heidi-wallet', undefined]) {
      const answer = await request(base, 'POST', '/flow/execute', { json: { applicationId, flowType } });
      assert.ok(answer.status >= 400 || answer.data?.flowStatus === 'ERROR', `${flowType}: HTTP ${answer.status} ${answer.text.slice(0, 200)}`);
    }
  }
});

test('through the proxy, ThunderID issues the approved credential and verifies it', async (t) => {
  const credential = await receive(base, token);
  await t.test('it has the approved details', () => {
    const { username, ...approved } = original;
    assert.deepEqual(credential.claims, approved);
    assert.equal(credential.payload.vct, 'urn:civictrust-lk:volunteer:1');
    assert.match(credential.payload.sub, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  });
  const show = (names, options) => present({ base, direct, ca }, credential, names, options);
  await t.test('the verifier accepts it, and learns only what was shown', async () => {
    const result = await show(REQUIRED);
    assert.equal(result.status, 'COMPLETED', result.error);
    assert.deepEqual(Object.keys(result.claims).sort(), [...REQUIRED, 'sub'].sort());
  });
  await t.test('the name is optional', async () => {
    assert.equal((await show([...REQUIRED, 'full_name'])).claims.full_name, original.full_name);
  });
  await t.test('a missing date fails', async () => {
    assert.match((await show(['activity', 'society'])).error, /mandatory claim missing: activity_date/);
  });
  await t.test('an edited activity fails', async () => {
    const result = await show(REQUIRED, { edit: ([salt, name, value]) => [salt, name, name === 'activity' ? FORGED : value] });
    assert.match(result.error, /does not match any digest/);
  });
  await t.test('someone else cannot present it', async () => {
    const { privateKey } = (await import('node:crypto')).generateKeyPairSync('ec', { namedCurve: 'P-256' });
    assert.match((await show(REQUIRED, { privateKey })).error, /key binding/);
  });
});
