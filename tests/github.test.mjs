import test from 'node:test';
import assert from 'node:assert/strict';
import { readRepo } from '../github.mjs';
const ask = names => readRepo({ owner: 'o', repo: 'r', sha: 'a'.repeat(40), names });
const fake = (t, codes) => { let n = 0; t.mock.method(globalThis, 'fetch', async () => { const status = codes[Math.min(n++, codes.length - 1)]; return new Response('hi', { status }); }); return () => n; };

test('超過 60 個檔案直接說明，不會偷偷少給', async t => {
  const n = fake(t, [200]);
  await assert.rejects(ask(Array.from({ length: 61 }, (_, i) => `f${i}.js`)), /已勾選 61 個檔案，最多 60 個/); assert.equal(n(), 0);
  assert.equal((await ask(Array.from({ length: 60 }, (_, i) => `f${i}.js`))).files.length, 60);
});
test('GitHub 偶發錯誤重試一次', async t => { const n = fake(t, [503, 200]); assert.equal((await ask(['a.js'])).files[0].text, 'hi'); assert.equal(n(), 2); });
test('重試後還是失敗就停', async t => { const n = fake(t, [502]); await assert.rejects(ask(['a.js']), /502/); assert.equal(n(), 2); });
test('被限流時不重試', async t => { const n = fake(t, [429]); await assert.rejects(ask(['a.js']), /限制讀取次數/); assert.equal(n(), 1); });
