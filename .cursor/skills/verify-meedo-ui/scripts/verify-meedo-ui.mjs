#!/usr/bin/env node
/**
 * Launch, check, and tear down the Meedo web UI plus the isolated Meedo API.
 *
 * The API is started by meedo-server's verify-meedo-api skill. This script does
 * not create a database, run migrations, or seed.
 *
 *   node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs launch
 *   node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs doctor
 *   node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs cleanup
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_ROOT = path.resolve(SCRIPT_DIR, '..');
const FRONTEND_ROOT = path.resolve(SKILL_ROOT, '..', '..', '..');
const BACKEND_ROOT = path.resolve(FRONTEND_ROOT, '..', 'meedo-server');
const BACKEND_HELPER = path.join(
  BACKEND_ROOT,
  '.cursor',
  'skills',
  'verify-meedo-api',
  'scripts',
  'verify-meedo-api.mjs',
);
const BACKEND_STATE = path.join(
  BACKEND_ROOT,
  '.cursor',
  'skills',
  'verify-meedo-api',
  'run',
  'state.json',
);

const RUN_DIR = path.join(SKILL_ROOT, '.run');
const INSTANCE_PATH = path.join(RUN_DIR, 'instance.json');
const LOG_PATH = path.join(RUN_DIR, 'stdout.log');

const UI_PORT = 14200;
const UI_URL = `http://localhost:${UI_PORT}`;
const READY_TIMEOUT_MS = 360_000;
const READY_LINE = /^ready api=(\S+) pid=(\d+) database=(\S+) attendanceThrough=(\S+)\s*$/m;

function usage(exitCode = 1) {
  console.error(`Usage:
  node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs launch
  node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs doctor
  node .cursor/skills/verify-meedo-ui/scripts/verify-meedo-ui.mjs cleanup`);
  process.exit(exitCode);
}

function fail(message, extra) {
  console.error(message);
  if (extra !== undefined) {
    console.error(typeof extra === 'string' ? extra : JSON.stringify(extra, null, 2));
  }
  process.exit(1);
}

function ensureRunDir() {
  mkdirSync(RUN_DIR, { recursive: true });
}

function readJson(file) {
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  ensureRunDir();
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function loadInstance() {
  const instance = readJson(INSTANCE_PATH);
  if (!instance) fail('No verification UI on disk. Run launch first.');
  return instance;
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readStream(stream) {
  return new Promise((resolve, reject) => {
    if (!stream) {
      resolve('');
      return;
    }
    const chunks = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    stream.on('end', finish);
    stream.on('error', (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
    // A short-lived Windows process can close the pipe before these listeners
    // are attached. readableEnded covers that; the flag avoids a double resolve.
    if (stream.readableEnded) finish();
  });
}

function waitChild(child) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      resolve(code ?? 1);
    };
    child.once('error', () => finish(1));
    child.once('exit', (code) => finish(code));
    // Attach first, then check. exit is not replayed for late listeners, and
    // netstat has usually already exited by the time the pipes close.
    if (child.exitCode !== null || child.signalCode !== null) finish(child.exitCode);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pidListeningOnPort(port) {
  if (process.platform === 'win32') {
    const child = spawn('cmd', ['/c', `netstat -ano | findstr :${port}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const text = `${await readStream(child.stdout)}${await readStream(child.stderr)}`;
    await waitChild(child);
    const match = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.includes('LISTENING') && new RegExp(`:${port}\\s`).test(`${line} `));
    if (!match) return null;
    const pid = Number(match.trim().split(/\s+/).at(-1));
    return Number.isInteger(pid) ? pid : null;
  }

  const child = spawn('lsof', [`-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const text = (await readStream(child.stdout)).trim();
  await waitChild(child);
  const pid = Number(text.split(/\s+/)[0]);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function parentPid(pid) {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").ParentProcessId`],
        { encoding: 'utf8' },
      ).trim();
      const value = Number(out);
      return Number.isInteger(value) && value > 0 ? value : null;
    }
    const out = execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    const value = Number(out);
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function isInProcessTree(rootPid, pid) {
  if (pid === null) return false;
  let current = pid;
  for (let i = 0; i < 24; i += 1) {
    if (current === rootPid) return true;
    const parent = parentPid(current);
    if (parent === null || parent === current) return false;
    current = parent;
  }
  return false;
}

async function killTree(pid) {
  if (!pidAlive(pid)) return;
  if (process.platform === 'win32') {
    const child = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    await waitChild(child);
    return;
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    return;
  }
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline && pidAlive(pid)) await sleep(100);
  if (pidAlive(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
}

function requireBackendHelper() {
  if (!existsSync(BACKEND_HELPER)) {
    fail(
      `Backend verification skill is missing at ${BACKEND_HELPER}. Check out meedo-server next to this repo and follow its verify-meedo-api Launch section. This script does not start Nest itself.`,
    );
  }
}

function parseReady(text) {
  const match = text.match(READY_LINE);
  if (!match) return null;
  return {
    api: match[1],
    pid: Number(match[2]),
    database: match[3],
    attendanceThrough: match[4],
  };
}

function runBackend(command) {
  requireBackendHelper();
  // spawnSync, not an async pipe. A piped child under a top-level await can let
  // Node 24 decide the event loop is empty and exit before the API is ready.
  const result = spawnSync(process.execPath, [BACKEND_HELPER, command], {
    cwd: BACKEND_ROOT,
    env: process.env,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 20 * 1024 * 1024,
  });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  return {
    code: result.status ?? 1,
    stdout,
    stderr,
    ready: parseReady(`${stdout}\n${stderr}`),
  };
}

function databaseIsUp(body) {
  if (!body || typeof body !== 'object') return false;
  const payload = body.info?.database ? body : body.data;
  return payload?.status === 'ok' && payload?.info?.database?.status === 'up';
}

async function proxyHealth(apiUpstream) {
  try {
    const response = await fetch(`${UI_URL}/api/v1/health`);
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return {
        ok: false,
        detail: `GET /api/v1/health returned HTTP ${response.status} but not JSON. The UI is not using --configuration verify, so it is not proxying to ${apiUpstream}.`,
      };
    }
    if (response.status === 200 && databaseIsUp(body)) return { ok: true, detail: 'ok' };
    return { ok: false, detail: `HTTP ${response.status} ${text.slice(0, 300)}` };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

async function pageIsServed() {
  try {
    const response = await fetch(UI_URL);
    const html = await response.text();
    return response.status === 200 && html.includes('<app-root>') && html.includes('MeedoV3');
  } catch {
    return false;
  }
}

function readBackendState() {
  return readJson(BACKEND_STATE);
}

function assertUpstream(apiUpstream) {
  if (typeof apiUpstream !== 'string' || !/^http:\/\/127\.0\.0\.1:\d+$/.test(apiUpstream)) {
    return `API upstream ${apiUpstream ?? 'missing'} is not the isolated loopback API.`;
  }
  if (apiUpstream.endsWith(':8000')) return 'Refusing the developer API on port 8000.';
  return null;
}

async function frontendReady(instance) {
  const upstreamProblem = assertUpstream(instance.apiUpstream);
  if (upstreamProblem) return upstreamProblem;
  if (!pidAlive(instance.pid)) return `Recorded pid ${instance.pid} is not running.`;
  const occupant = await pidListeningOnPort(instance.port);
  if (!isInProcessTree(instance.pid, occupant)) {
    return `Port ${instance.port} is not owned by the verification process tree of pid ${instance.pid} (found ${occupant ?? 'nobody'}).`;
  }
  if (!(await pageIsServed())) return `${instance.url} is not serving the Meedo shell.`;
  const health = await proxyHealth(instance.apiUpstream);
  if (!health.ok) return health.detail;
  return null;
}

function bunAvailable() {
  const child = spawn(process.platform === 'win32' ? 'bun.exe' : 'bun', ['--version'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  return waitChild(child).then((code) => code === 0);
}

async function launch() {
  const keepAlive = setInterval(() => {}, 1000);
  try {
    await launchBody();
  } finally {
    clearInterval(keepAlive);
  }
}

async function launchBody() {
  if (!existsSync(path.join(FRONTEND_ROOT, 'node_modules', '@angular', 'cli'))) {
    fail('Dependencies are missing. From the meedo-client root run `bun install`, then launch again.');
  }
  if (!(await bunAvailable())) {
    fail('bun is not on PATH. This repo starts with `bun run start`. Install bun, then launch again.');
  }

  const existing = readJson(INSTANCE_PATH);
  if (existing && pidAlive(existing.pid)) {
    const problem = await frontendReady(existing);
    if (!problem) {
      const backend = await runBackend('doctor');
      if (backend.code === 0 && backend.ready && backend.ready.api === existing.apiUpstream) {
        console.log(JSON.stringify({
          reused: true,
          ...existing,
          database: backend.ready.database,
          attendanceThrough: backend.ready.attendanceThrough,
          backend: 'ready',
        }, null, 2));
        return;
      }
      fail('The verification UI is up, but the API doctor failed. Run cleanup, then launch.', {
        stderr: backend.stderr,
        stdout: backend.stdout,
      });
    }
    fail(`A verification UI is already running and is not healthy (${problem}). Run cleanup first.`);
  }

  const occupant = await pidListeningOnPort(UI_PORT);
  if (occupant !== null && !(existing && isInProcessTree(existing.pid, occupant))) {
    fail(
      `Port ${UI_PORT} is already in use by pid ${occupant}. Refuse to attach to a shared dev server. Stop that process, or run cleanup if it is a previous verification UI.`,
    );
  }

  const alreadyRecorded = Boolean(readBackendState());
  const backendLaunch = runBackend(alreadyRecorded ? 'doctor' : 'launch');
  if (backendLaunch.code !== 0 || !backendLaunch.ready) {
    const message = alreadyRecorded
      ? 'A verification API is already recorded and its doctor failed. Run cleanup, then launch. This script does not start a second API.'
      : 'Backend launch failed. Follow the Launch section of ../meedo-server/.cursor/skills/verify-meedo-api/SKILL.md. This script does not start Nest itself.';
    fail(message, { stderr: backendLaunch.stderr, stdout: backendLaunch.stdout });
  }
  const upstreamProblem = assertUpstream(backendLaunch.ready.api);
  if (upstreamProblem) {
    await runBackend('cleanup');
    fail(upstreamProblem);
  }

  const state = readBackendState();
  if (!state || state.apiBase !== backendLaunch.ready.api) {
    await runBackend('cleanup');
    fail('Backend launch did not record the API base this UI proxies to.', state);
  }

  ensureRunDir();
  writeFileSync(LOG_PATH, '', 'utf8');
  const stdoutFd = openSync(LOG_PATH, 'a');
  const stderrFd = openSync(LOG_PATH, 'a');
  const bun = process.platform === 'win32' ? 'bun.exe' : 'bun';
  const child = spawn(
    bun,
    ['run', 'start', '--', '--configuration', 'verify', '--host', 'localhost', '--port', String(UI_PORT)],
    {
      cwd: FRONTEND_ROOT,
      env: { ...process.env, NG_CLI_ANALYTICS: 'false' },
      detached: true,
      stdio: ['ignore', stdoutFd, stderrFd],
      windowsHide: true,
    },
  );
  closeSync(stdoutFd);
  closeSync(stderrFd);
  child.unref();

  if (!child.pid) {
    await runBackend('cleanup');
    fail('Failed to spawn bun run start.');
  }

  const instance = {
    pid: child.pid,
    port: UI_PORT,
    url: UI_URL,
    apiBaseUrl: `${UI_URL}/api/v1`,
    apiUpstream: backendLaunch.ready.api,
    runId: state.runId ?? null,
    database: backendLaunch.ready.database,
    attendanceThrough: backendLaunch.ready.attendanceThrough,
    startedAt: new Date().toISOString(),
  };
  writeJson(INSTANCE_PATH, instance);

  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastProblem = 'timeout';
  try {
    while (Date.now() < deadline) {
      if (!pidAlive(child.pid)) {
        throw new Error(`UI process ${child.pid} exited before becoming ready. See ${LOG_PATH}`);
      }
      lastProblem = (await frontendReady(instance)) ?? '';
      if (!lastProblem) break;
      await sleep(1000);
    }
    if (lastProblem) {
      throw new Error(`UI did not become ready at ${UI_URL} within ${READY_TIMEOUT_MS}ms (${lastProblem}). See ${LOG_PATH}`);
    }
    const listener = await pidListeningOnPort(UI_PORT);
    console.log(JSON.stringify({ reused: false, ...instance, listenerPid: listener, backend: 'ready' }, null, 2));
  } catch (error) {
    await killTree(child.pid);
    await runBackend('cleanup');
    rmSync(RUN_DIR, { recursive: true, force: true });
    fail(error instanceof Error ? error.message : String(error));
  }
}

async function doctor() {
  const instance = loadInstance();
  const problem = await frontendReady(instance);
  if (problem) fail(problem);

  const backend = await runBackend('doctor');
  if (backend.code !== 0 || !backend.ready) {
    fail('Backend doctor failed. Do not drive the UI.', {
      stderr: backend.stderr,
      stdout: backend.stdout,
    });
  }
  if (backend.ready.api !== instance.apiUpstream) {
    fail(`Backend doctor API ${backend.ready.api} is not the UI upstream ${instance.apiUpstream}.`);
  }
  if (!backend.ready.database.startsWith('meedo_verify_')) {
    fail(`Backend database ${backend.ready.database} is not a verification database.`);
  }

  console.log(JSON.stringify({
    ok: true,
    url: instance.url,
    pid: instance.pid,
    port: instance.port,
    apiBaseUrl: instance.apiBaseUrl,
    apiUpstream: instance.apiUpstream,
    runId: instance.runId,
    database: backend.ready.database,
    attendanceThrough: backend.ready.attendanceThrough,
    ui: 'serving',
    apiProxy: 'ok',
    backend: 'ready',
  }, null, 2));
}

async function cleanup() {
  const instance = readJson(INSTANCE_PATH);
  if (instance?.pid) await killTree(instance.pid);
  rmSync(RUN_DIR, { recursive: true, force: true });

  const backend = await runBackend('cleanup');
  if (backend.code !== 0) {
    fail('The UI process was stopped, but backend cleanup failed. The verification API or its database may still be present.', {
      stderr: backend.stderr,
      stdout: backend.stdout,
    });
  }

  console.log(JSON.stringify({
    ok: true,
    killedPid: instance?.pid ?? null,
    backend: backend.stdout.trim() || 'cleaned',
    evidenceKeptAt: path.join(SKILL_ROOT, 'artifacts'),
  }, null, 2));
}

const [command] = process.argv.slice(2);
if (command === 'launch') await launch();
else if (command === 'doctor') await doctor();
else if (command === 'cleanup') await cleanup();
else if (command === 'help') usage(0);
else usage(1);
