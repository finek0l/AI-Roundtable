import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const SERVER_PATH = fileURLToPath(new URL('../server.mjs', import.meta.url));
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

function fakeClaudeSource() {
  return `'use strict';
const args = process.argv.slice(2);
if (args[0] === 'auth' && args[1] === 'status') {
  process.stdout.write('{"loggedIn":true}\\n');
} else {
  process.stdin.resume();
  process.stdin.on('error', () => {});
  process.stdin.on('end', () => {
    process.stdout.write(JSON.stringify({ is_error: false, result: 'ok', model: 'fake-claude' }) + '\\n');
  });
}
`;
}

function writeFakeClaude(binDir) {
  const code = fakeClaudeSource();
  if (WIN) {
    const pkgDir = path.join(binDir, 'node_modules', 'fake-cli');
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(path.join(pkgDir, 'claude.cjs'), code, 'utf8');
    writeFileSync(path.join(binDir, 'claude.cmd'), '@echo off\r\n"%~dp0\\node_modules\\fake-cli\\claude.cjs" %*\r\n', 'utf8');
    return;
  }
  const target = path.join(binDir, 'claude');
  writeFileSync(target, `#!${process.execPath}\n${code}`, { mode: 0o755 });
  chmodSync(target, 0o755);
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

test('達到 MAX_CALLS 後回 429，透過 /api/more 續用並驗證安全標頭與 cookie', { timeout: 30_000 }, async () => {
  const rootDir = mkdtempSync(path.join(os.tmpdir(), 'rt-limit-'));
  const binDir = path.join(rootDir, 'bin');
  const emptyHome = path.join(rootDir, 'home');
  const memDir = path.join(rootDir, 'memory');
  const tmpSub = path.join(rootDir, 'tmp');
  let server = null;

  try {
    for (const d of [binDir, emptyHome, memDir, tmpSub]) mkdirSync(d, { recursive: true });
    if (!WIN) writeFileSync(path.join(binDir, 'package.json'), '{"type":"commonjs"}', 'utf8');
    writeFakeClaude(binDir);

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
      MAX_CALLS: '1',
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
    const chat = content => api('/api/chat', {
      method: 'POST',
      body: JSON.stringify({ seat: 'claude', messages: [{ role: 'user', content }] }),
    });
    const ping = async () => {
      const res = await api('/api/ping');
      assert.equal(res.status, 200);
      return res.json();
    };

    const r1 = await chat('first');
    assert.equal(r1.status, 200);
    const j1 = await r1.json();
    assert.equal(j1.text, 'ok');
    assert.equal(j1.error, undefined);

    const r2 = await chat('second');
    assert.equal(r2.status, 429);
    const j2 = await r2.json();
    assert.equal(j2.capped, true);
    assert.equal(j2.fatal, true);
    assert.equal(typeof j2.error, 'string');
    assert.ok(j2.error.length > 0);
    assert.deepEqual(await ping(), { ok: true, calls: 1, max: 1 });

    const m1 = await api('/api/more', { method: 'POST' });
    assert.equal(m1.status, 200);
    assert.deepEqual(await m1.json(), { ok: true, calls: 1, max: 2 });

    const m2 = await api('/api/more', { method: 'POST' });
    assert.equal(m2.status, 200);
    assert.deepEqual(await m2.json(), { ok: true, calls: 1, max: 2 });

    const r3 = await chat('third');
    assert.equal(r3.status, 200);
    const j3 = await r3.json();
    assert.equal(j3.text, 'ok');
    assert.equal(j3.error, undefined);
    assert.deepEqual(await ping(), { ok: true, calls: 2, max: 2 });

    const noHeader = await fetch(`${base}/api/more`, {
      method: 'POST',
      headers: { Cookie: cookie },
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(noHeader.status, 403);
    assert.deepEqual(await ping(), { ok: true, calls: 2, max: 2 });

    const noCookie = await fetch(`${base}/api/more`, {
      method: 'POST',
      headers: { 'X-Roundtable': '1' },
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(noCookie.status, 403);
    assert.deepEqual(await ping(), { ok: true, calls: 2, max: 2 });
  } finally {
    await stopServer(server);
    try { rmSync(rootDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 略過 */ }
  }
});
