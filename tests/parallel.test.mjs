import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const SERVER_PATH = fileURLToPath(new URL('../server.mjs', import.meta.url));
const MAX_CALLS = 20;

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function findPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const addr = probe.address();
      probe.close(err => (err ? reject(err) : resolve(addr.port)));
    });
  });
}

function fakeSource(seat, stateDir) {
  return `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const seat = ${JSON.stringify(seat)};
const stateDir = ${JSON.stringify(stateDir)};

if (seat === 'claude' && args[0] === 'auth' && args[1] === 'status') {
  process.stdout.write('{"loggedIn":true}\\n');
  process.exit(0);
}
if (seat === 'codex' && args[0] === 'login' && args[1] === 'status') {
  process.stdout.write('Logged in\\n');
  process.exit(0);
}

process.stdin.resume();
process.stdin.on('error', () => {});

let n = 1;
for (;;) {
  const started = path.join(stateDir, seat + '-' + n + '.started');
  try {
    fs.writeFileSync(started, String(process.pid), { flag: 'wx' });
    break;
  } catch (err) {
    if (err && err.code === 'EEXIST') { n++; continue; }
    process.stderr.write(String(err) + '\\n');
    process.exit(2);
  }
}

const releaseFile = path.join(stateDir, seat + '-' + n + '.release');
const releaseAll = path.join(stateDir, 'release-all');
const deadline = Date.now() + 20000;
const timer = setInterval(() => {
  if (fs.existsSync(releaseFile) || fs.existsSync(releaseAll)) {
    clearInterval(timer);
    if (seat === 'claude') {
      process.stdout.write(JSON.stringify({ is_error: false, result: 'claude-' + n, model: 'fake-claude' }) + '\\n');
    } else {
      process.stdout.write(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'chatgpt-' + n } }) + '\\n');
    }
    process.exit(0);
  }
  if (Date.now() > deadline) {
    clearInterval(timer);
    process.stderr.write('fake cli timed out waiting for release\\n');
    process.exit(1);
  }
}, 25);
`;
}

function writeFakeCli(binDir, stateDir, bin) {
  const code = fakeSource(bin, stateDir);
  if (WIN) {
    const pkgDir = path.join(binDir, 'node_modules', 'fake-cli');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(path.join(pkgDir, `${bin}.cjs`), code, 'utf8');
    writeFileSync(path.join(binDir, `${bin}.cmd`), `@echo off\r\n"%~dp0\\node_modules\\fake-cli\\${bin}.cjs" %*\r\n`, 'utf8');
    return;
  }
  const target = path.join(binDir, bin);
  writeFileSync(target, `#!${process.execPath}\n${code}`, { mode: 0o755 });
  chmodSync(target, 0o755);
}

async function waitForFile(filePath, server, logs, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(filePath)) return;
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`伺服器提早結束（${server.exitCode ?? server.signalCode}）：${logs.stderr || logs.stdout}`);
    }
    await delay(25);
  }
  throw new Error(`等待檔案逾時：${filePath}`);
}

async function waitForToken(server, logs, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const m = logs.stdout.match(/\/enter\?k=([A-Za-z0-9_-]+)/);
    if (m) return m[1];
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`伺服器啟動失敗（${server.exitCode ?? server.signalCode}）：${logs.stderr || logs.stdout}`);
    }
    await delay(25);
  }
  throw new Error(`等待啟動網址逾時：${logs.stderr || logs.stdout}`);
}

async function stopServer(server) {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const closed = new Promise(resolve => server.once('close', resolve));
  try { server.stdout?.destroy(); } catch { /* 略過 */ }
  try { server.stderr?.destroy(); } catch { /* 略過 */ }
  try { server.kill('SIGTERM'); } catch { /* 略過 */ }
  const first = await Promise.race([closed.then(() => true), delay(3000).then(() => false)]);
  if (!first) {
    try { server.kill('SIGKILL'); } catch { /* 略過 */ }
    await Promise.race([closed, delay(2000)]);
  }
}

test('不同席位可並行發言，同席鎖定回 409，結束後可再次發言且 calls 計數正確', { timeout: 30_000 }, async () => {
  const rootDir = mkdtempSync(path.join(os.tmpdir(), 'rt-parallel-'));
  const binDir = path.join(rootDir, 'bin');
  const stateDir = path.join(rootDir, 'state');
  const emptyHome = path.join(rootDir, 'home');
  const memDir = path.join(rootDir, 'memory');
  const tmpSub = path.join(rootDir, 'tmp');
  const pending = [];
  let server = null;

  try {
    for (const d of [binDir, stateDir, emptyHome, memDir, tmpSub]) mkdirSync(d, { recursive: true });
    if (!WIN) writeFileSync(path.join(binDir, 'package.json'), '{"type":"commonjs"}', 'utf8');
    writeFakeCli(binDir, stateDir, 'claude');
    writeFakeCli(binDir, stateDir, 'codex');

    const port = await findPort();
    const base = `http://127.0.0.1:${port}`;
    const env = {
      PATH: binDir,
      HOME: emptyHome,
      USERPROFILE: emptyHome,
      APPDATA: emptyHome,
      LOCALAPPDATA: emptyHome,
      ProgramFiles: emptyHome,
      TEMP: tmpSub,
      TMP: tmpSub,
      TMPDIR: tmpSub,
      NO_OPEN: '1',
      MEMORY_DIR: memDir,
      PORT: String(port),
      MAX_CALLS: String(MAX_CALLS),
      TIMEOUT_MS: '15000',
    };
    if (WIN) {
      const sysRoot = process.env.SYSTEMROOT || process.env.SystemRoot;
      if (sysRoot) env.SYSTEMROOT = sysRoot;
      if (process.env.SYSTEMDRIVE) env.SYSTEMDRIVE = process.env.SYSTEMDRIVE;
      if (process.env.WINDIR) env.WINDIR = process.env.WINDIR;
    }

    const logs = { stdout: '', stderr: '' };
    server = spawn(process.execPath, [SERVER_PATH], { cwd: rootDir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.setEncoding('utf8').on('data', chunk => { logs.stdout += chunk; });
    server.stderr.setEncoding('utf8').on('data', chunk => { logs.stderr += chunk; });

    const token = await waitForToken(server, logs);
    const enterRes = await fetch(`${base}/enter?k=${token}`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    assert.equal(enterRes.status, 302);
    const setCookie = enterRes.headers.get('set-cookie') || '';
    const cookie = setCookie.split(';')[0];
    assert.ok(cookie.startsWith(`rt${port}=`), `缺少登入 cookie：${setCookie}`);

    const api = (pathname, options = {}) => fetch(`${base}${pathname}`, {
      ...options,
      signal: options.signal ?? AbortSignal.timeout(15_000),
      headers: {
        Cookie: cookie,
        'X-Roundtable': '1',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
    const chatBody = (seat, content) => JSON.stringify({ seat, messages: [{ role: 'user', content }] });
    const ping = async () => {
      const res = await api('/api/ping');
      assert.equal(res.status, 200);
      return res.json();
    };

    const p0 = await ping();
    assert.deepEqual(p0, { ok: true, calls: 0, max: MAX_CALLS });

    const claudeReq1 = api('/api/chat', { method: 'POST', body: chatBody('claude', 'hello claude') });
    const chatgptReq1 = api('/api/chat', { method: 'POST', body: chatBody('chatgpt', 'hello chatgpt') });
    pending.push(claudeReq1, chatgptReq1);

    await Promise.all([
      waitForFile(path.join(stateDir, 'claude-1.started'), server, logs),
      waitForFile(path.join(stateDir, 'codex-1.started'), server, logs),
    ]);

    const dupRes = await api('/api/chat', { method: 'POST', body: chatBody('claude', 'should conflict') });
    assert.equal(dupRes.status, 409);
    const dupJson = await dupRes.json();
    assert.ok(dupJson.error, '409 回應應包含錯誤訊息');
    assert.equal(existsSync(path.join(stateDir, 'claude-2.started')), false, '被 409 擋下的請求不應啟動假工具');

    const p1 = await ping();
    assert.deepEqual(p1, { ok: true, calls: 2, max: MAX_CALLS });

    writeFileSync(path.join(stateDir, 'claude-1.release'), 'go', 'utf8');
    writeFileSync(path.join(stateDir, 'codex-1.release'), 'go', 'utf8');

    const [claudeRes1, chatgptRes1] = await Promise.all([claudeReq1, chatgptReq1]);
    assert.equal(claudeRes1.status, 200);
    assert.equal(chatgptRes1.status, 200);
    assert.equal((await claudeRes1.json()).text, 'claude-1');
    assert.equal((await chatgptRes1.json()).text, 'chatgpt-1');

    const claudeReq2 = api('/api/chat', { method: 'POST', body: chatBody('claude', 'second claude') });
    pending.push(claudeReq2);
    await waitForFile(path.join(stateDir, 'claude-2.started'), server, logs);
    writeFileSync(path.join(stateDir, 'claude-2.release'), 'go', 'utf8');

    const claudeRes2 = await claudeReq2;
    assert.equal(claudeRes2.status, 200);
    assert.equal((await claudeRes2.json()).text, 'claude-2');

    const p2 = await ping();
    assert.deepEqual(p2, { ok: true, calls: 3, max: MAX_CALLS });
  } finally {
    try { writeFileSync(path.join(stateDir, 'release-all'), 'stop', 'utf8'); } catch { /* 略過 */ }
    await stopServer(server);
    await Promise.allSettled(pending);
    try { rmSync(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 略過 */ }
  }
});
