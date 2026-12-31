import test from 'node:test';
import assert from 'node:assert/strict';
import { bytes, fit, underBytes } from '../prompt.mjs';
const log = n => Array.from({ length: n }, (_, i) => i % 4 === 1 ? `[你先前的發言]\n（#${i + 1}）${'我'.repeat(300)}` : `[#${i + 1} GPT，第 1 輪]\n${'字'.repeat(300)}\n\n第二段`).join('\n\n');

test('放得下就不動', () => assert.equal(fit('短', 100), '短'));
test('省略時保留開場和最新的，並列出少了哪幾則', () => {
  const t = fit(log(30), 6000);
  assert.ok(t.length <= 6000); assert.ok(t.startsWith('[#1 ')); assert.ok(t.includes('（#30）'));
  const gone = t.match(/（省略了較早的發言：([^。]*)/)[1].match(/\d+/g).map(Number), seen = [...t.matchAll(/^(?:\[#(\d+) |（#(\d+)）)/gm)].map(m => +(m[1] || m[2]));
  assert.deepEqual([...gone, ...seen].sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i + 1));
});
test('單則太長會標明截斷', () => { const t = fit(`[#1 你]\n題目\n\n[#2 A]\n${'長'.repeat(20000)}`, 6000); assert.ok(t.length <= 6000 && t.includes('本則已截斷')); });
test('依位元組上限縮短後仍有最新一則', () => {
  const src = log(400), t = underBytes(n => fit(src, n), src.length, 90_000);
  assert.ok(bytes(t) <= 90_000); assert.ok(bytes(t) > 70_000); assert.ok(t.includes('[#400 '));
});
