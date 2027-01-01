#!/usr/bin/env node
// Starts ThunderID for use with a phone wallet:
//
//   phone -> Cloudflare tunnel -> proxy (127.0.0.1:8091) -> ThunderID (localhost:8090)
//
// The tunnel address changes each time, so ThunderID's settings files are edited
// for this run and put back on exit. Press Ctrl+C to stop everything.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { createProxy } from '../proxy/server.mjs';

const root = path.resolve(import.meta.dirname, '..');
// These defaults suit normal use. Tests override them to run a second copy.
const dir = path.resolve(process.env.CIVICTRUST_THUNDERID_DIR || path.join(root, 'runtime/thunderid'));
const port = Number(process.env.CIVICTRUST_THUNDERID_PORT || 8090);
const proxyPort = Number(process.env.CIVICTRUST_PROXY_PORT || 8091);
const fixedPublicUrl = process.env.CIVICTRUST_PUBLIC_URL; // skips the tunnel
const local = `https://localhost:${port}`;

const files = {
  deployment: path.join(dir, 'deployment.yaml'),
  csp: path.join(dir, 'config/resources/server_configs/csp.yaml'),
  cors: path.join(dir, 'config/resources/server_configs/cors.yaml'),
};
// Kept outside config/, because ThunderID loads every file it finds there.
const backupDir = path.join(dir, 'civictrust-originals');
const backupOf = (file) => path.join(backupDir, path.basename(file));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const children = [];
let stopping = false;
let ownsSettings = false; // false until we know no other copy is running
let proxy;

function restoreSettings() {
  for (const file of [files.deployment, files.csp]) {
    if (fs.existsSync(backupOf(file))) fs.renameSync(backupOf(file), file);
  }
  if (fs.existsSync(files.cors) && fs.readFileSync(files.cors, 'utf8').startsWith('# CivicTrust')) {
    fs.rmSync(files.cors);
  }
}

// Replaces text that must appear exactly once, so a changed file is never half-edited.
function replaceOnce(text, find, replacement, name) {
  if (text.split(find).length !== 2) throw new Error(`Could not find the expected text in ${name}. Nothing was changed.`);
  return text.replace(find, () => replacement);
}

function applySettings(publicUrl) {
  const { hostname, port: publicPort, origin } = new URL(publicUrl);
  const deployment = fs.readFileSync(files.deployment, 'utf8');
  if (/^\s*public_url:|^gate_client:|^openid4vp:/m.test(deployment)) {
    throw new Error('deployment.yaml already has public address settings. Remove them first. Nothing was changed.');
  }
  if (fs.existsSync(files.cors)) throw new Error('cors.yaml already exists. Nothing was changed.');
  const newDeployment = `${replaceOnce(deployment, `  port: ${port}\n`, `  port: ${port}\n  public_url: "${origin}"\n`, 'deployment.yaml').trimEnd()}

gate_client:
  hostname: "${hostname}"
  port: ${publicPort || 443}
  scheme: "https"
  path: "/gate"

openid4vp:
  client_id_scheme: "x509_hash"
`;
  // The Console stays on localhost but must fetch its sign-in token from the public address.
  const allowed = '          - "https://thunderid.dev"\n';
  const newCsp = replaceOnce(fs.readFileSync(files.csp, 'utf8'), allowed, `${allowed}          - "${origin}"\n`, 'csp.yaml');

  fs.mkdirSync(backupDir, { recursive: true });
  for (const file of [files.deployment, files.csp]) fs.copyFileSync(file, backupOf(file), fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(files.deployment, newDeployment);
  fs.writeFileSync(files.csp, newCsp);
  fs.writeFileSync(files.cors, `# CivicTrust: written by scripts/start.mjs and removed when it stops.
resource_type: server_config
name: cors
value:
  allowedOrigins:
    - "${local}"
`);
}

const portInUse = (p) => new Promise((resolve) => {
  const socket = net.connect(p, '127.0.0.1');
  socket.on('connect', () => { socket.destroy(); resolve(true); });
  socket.on('error', () => resolve(false));
});

function run(name, command, args, options) {
  const child = spawn(command, args, options);
  child.on('error', (error) => stop(1, `${name} could not start: ${error.message}`));
  // Ctrl+C reaches the child too, so give our own handler time to run first.
  child.on('exit', () => setTimeout(() => stop(1, `${name} stopped unexpectedly.${name === 'ThunderID' ? ' See server.log in its folder.' : ''}`), 300));
  children.push(child);
  return child;
}

async function openTunnel() {
  const program = path.join(root, 'runtime/bin/cloudflared');
  const child = run('The tunnel', program,
    ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${proxyPort}`],
    { stdio: ['ignore', 'ignore', 'pipe'] });
  let output = '';
  child.stderr.on('data', (data) => { if (output.length < 200_000) output += data; });
  for (let i = 0; i < 80; i++) {
    const address = output.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/);
    if (address && output.includes('Registered tunnel connection')) return address[0];
    await sleep(500);
  }
  throw new Error('The tunnel did not start within 40 seconds. Check your internet connection and try again.');
}

const isLive = (ca) => new Promise((resolve) => {
  https.get(`${local}/health/liveness`, { ca, timeout: 2000 }, (res) => { res.resume(); resolve(res.statusCode === 200); })
    .on('error', () => resolve(false)).on('timeout', function () { this.destroy(); });
});

async function stop(code, message) {
  if (stopping) return;
  stopping = true;
  if (message) console.error(`\n${message}`);
  console.log('\nStopping...');
  proxy?.close();
  proxy?.closeAllConnections();
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM');
  for (let i = 0; i < 50 && children.some((c) => c.exitCode === null && c.signalCode === null); i++) await sleep(100);
  if (ownsSettings) {
    restoreSettings();
    console.log("Stopped. ThunderID's settings are back to how they were.");
  }
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));

try {
  if (!fs.existsSync(path.join(dir, 'config/certs/server.cert'))) {
    throw new Error("ThunderID is not set up yet. Run ./scripts/setup.sh, then ThunderID's own setup.sh.");
  }
  for (const [p, name] of [[port, 'ThunderID'], [proxyPort, 'The proxy']]) {
    if (await portInUse(p)) throw new Error(`Port ${p} is in use. ${name} may already be running. Stop it, then try again.`);
  }
  ownsSettings = true;
  restoreSettings(); // in case the last run was cut off
  const ca = fs.readFileSync(path.join(dir, 'config/certs/server.cert'));

  // The proxy starts first, so the tunnel can never reach anything else.
  proxy = createProxy({ target: local, ca, log: (line) => console.log(`  ${line}`) });
  await new Promise((resolve, reject) => proxy.once('error', reject).listen(proxyPort, '127.0.0.1', resolve));

  if (!fixedPublicUrl) console.log('Opening the tunnel...');
  const publicUrl = fixedPublicUrl || await openTunnel();
  applySettings(publicUrl);

  console.log('Starting ThunderID...');
  const log = fs.openSync(path.join(dir, 'server.log'), 'w', 0o600);
  // Runs the program itself, as ThunderID's start.sh does. We skip start.sh because its
  // port check also counts a browser's old connections, and then refuses to start.
  run('ThunderID', path.join(dir, 'thunderid'), [],
    { cwd: dir, env: { ...process.env, BACKEND_PORT: String(port) }, stdio: ['ignore', log, log] });
  let live = false;
  for (let i = 0; i < 60 && !live && !stopping; i++) { live = await isLive(ca); if (!live) await sleep(500); }
  if (!live) throw new Error('ThunderID did not start. See server.log in its folder.');

  console.log(`
Ready.
  Console (this Mac only):  ${local}/console
  Wallet address (public):  ${new URL(publicUrl).origin}

Keep this window open. Press Ctrl+C to stop everything.
Requests that reach the proxy:`);
} catch (error) {
  await stop(1, error.message);
}
