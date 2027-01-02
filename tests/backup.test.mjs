import test from 'node:test';
import assert from 'node:assert/strict';
import { backupText } from '../public/backup.js';

const at = new Date(2026, 0, 2, 15, 4, 5);

test('一般訊息含序號、名字、輪次、模型和內文', () => {
  const t = backupText([
    { seq: 1, who: 'user', name: '你', text: '題目在這' },
    { seq: 2, who: 'agent', name: 'Claude', round: 1, model: 'opus', text: '我的看法' },
  ], at);
  assert.ok(t.includes('2026-01-02 15:04:05'));
  assert.ok(t.includes('#1'));
  assert.ok(t.includes('你'));
  assert.ok(t.includes('題目在這'));
  assert.ok(t.includes('#2'));
  assert.ok(t.includes('Claude'));
  assert.ok(t.includes('第 1 輪'));
  assert.ok(t.includes('opus'));
  assert.ok(t.includes('我的看法'));
  assert.ok(t.indexOf('#1') < t.indexOf('#2'));
  assert.ok(t.indexOf('題目在這') < t.indexOf('我的看法'));
});

test('失敗紀錄寫出 error', () => {
  const t = backupText([{ seq: 5, who: 'agent', name: 'Gemini', round: 2, model: 'gemini-test', text: '', error: '這次發言失敗原因' }], at);
  assert.ok(t.includes('#5'));
  assert.ok(t.includes('Gemini'));
  assert.ok(t.includes('第 2 輪'));
  assert.ok(t.includes('gemini-test'));
  assert.ok(t.includes('這次發言失敗原因'));
});

test('略過 live 和 note', () => {
  const t = backupText([
    { seq: 1, who: 'user', name: '你', text: '題目在這' },
    { who: 'note', text: '平台註記不該留下' },
    { seq: 8, who: 'agent', name: 'Claude', round: 1, model: 'opus', text: '這則還在想', live: true },
    { seq: 3, who: 'agent', name: 'ChatGPT', round: 1, model: 'gpt', text: '正式回答' },
  ], at);
  assert.ok(t.includes('題目在這'));
  assert.ok(t.includes('正式回答'));
  assert.equal(t.includes('平台註記不該留下'), false);
  assert.equal(t.includes('這則還在想'), false);
  assert.equal(t.includes('#8'), false);
});

test('分工有 raw 時寫出完整內容', () => {
  const t = backupText([{
    seq: 4, who: 'agent', name: 'Claude', round: 1, model: 'opus', job: true,
    text: '只是摘要沒有程式碼', raw: '=== 檔案：a.js\n完整程式碼在這',
  }], at);
  assert.ok(t.includes('=== 檔案：a.js'));
  assert.ok(t.includes('完整程式碼在這'));
  assert.equal(t.includes('只是摘要沒有程式碼'), false);
});

test('一般附件完整保留檔名、note 和文字，含不再參考', () => {
  const t = backupText([{
    seq: 1, who: 'user', name: '你', text: '請看附件',
    files: [
      { name: 'plain.txt', note: '一般備註', text: '一般附件全文' },
      { name: 'old.txt', note: '停用備註', text: '停用附件全文', off: true },
    ],
  }], at);
  for (const s of ['plain.txt', '一般備註', '一般附件全文', 'old.txt', '停用備註', '停用附件全文', '不再參考']) assert.ok(t.includes(s), s);
});

test('公開原始碼只列檔名和 note', () => {
  const t = backupText([{
    seq: 1, who: 'user', name: '你', text: '這是專案',
    files: [{ name: 'public/app.js', note: '來自 GitHub abc1234', text: 'SECRET_SOURCE_不該出現', open: true, off: true }],
  }], at);
  assert.ok(t.includes('public/app.js'));
  assert.ok(t.includes('來自 GitHub abc1234'));
  assert.equal(t.includes('SECRET_SOURCE_不該出現'), false);
});

test('附件含三個反引號時圍欄更長', () => {
  const text = '前面\n```\n程式\n`````\n後面';
  const t = backupText([{ seq: 1, who: 'user', name: '你', text: '看碼', files: [{ name: 'a.md', text }] }], at);
  assert.ok(t.includes(text));
  const lens = t.split('\n').filter(l => /^`+$/.test(l)).map(l => l.length);
  assert.ok(Math.max(...lens) > 5);
});

test('傳入的資料沒有被修改', () => {
  const file = { name: 'a.txt', note: 'n', text: 'body```', open: false, off: true };
  const msg = { seq: 1, who: 'user', name: '你', text: '原句', files: [file] };
  const log = [msg, { who: 'note', text: 'skip me' }, { seq: 2, who: 'agent', name: 'Claude', live: true, text: 'live', job: true, raw: 'raw' }];
  const snap = JSON.stringify(log);
  backupText(log, at);
  assert.equal(JSON.stringify(log), snap);
  assert.equal(log[0], msg);
  assert.equal(log[0].files[0], file);
});
