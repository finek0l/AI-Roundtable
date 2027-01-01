import test from 'node:test';
import assert from 'node:assert/strict';
import { clashes, pickForTalk, pickSource, readPlan, repoLink } from '../public/work.js';
import { taskId, workLabel, combine, exportWork } from '../public/work.js';
const people = [{ id: 'claude', name: 'Claude' }, { id: 'chatgpt', name: 'ChatGPT' }, { id: 'grok', name: 'Grok' }];

test('讀出分工，略過不參加和不認識的人', () => {
  const r = readPlan('先修錯誤。\n\n=== 負責：Claude\n改 public/app.js\n第二行\n**=== 負責: chatgpt ===**\n寫測試\n=== 負責：Grok\n不參加\n=== 負責：Mistral\n全部', people);
  assert.deepEqual(r, { why: '先修錯誤。', tasks: { claude: '改 public/app.js\n第二行', chatgpt: '寫測試' } });
  assert.deepEqual(readPlan('我覺得都可以', people).tasks, {});
});
test('放不下時，先放提到的檔案，而且只放整個檔案', () => {
  const files = [{ name: 'a.js', text: 'x'.repeat(500) }, { name: 'public/b.js', text: 'x'.repeat(900) }, { name: 'c.js', text: 'x'.repeat(300) }];
  assert.deepEqual(pickSource(files, '沒提到', 1500).left, ['a.js']);
  const r = pickSource(files, '改 public/b.js', 1500);
  assert.deepEqual([r.files.map(f => f.name), r.left], [['public/b.js', 'c.js'], ['a.js']]);
});
test('各自沒問題但改到同一段，要指出衝突', () => {
  const files = [{ name: 'a.js', text: 'one\ntwo\nthree' }], by = (name, old, neu, path = 'a.js') => ({ name, problems: [], edits: [{ path, old, neu, ok: true }] });
  assert.deepEqual(clashes(files, [by('A', 'one', '1'), by('B', 'three', '3')]), []);
  assert.match(clashes(files, [by('A', 'two', '2'), by('B', 'two', 'II')])[0], /^B：/);
  assert.equal(clashes(files, [by('A', '', 'x', 'n.js'), by('B', '', 'y', 'n.js')]).length, 1);
});

test('認出專案網址，後面直接接中文也可以', () => {
  const u = t => repoLink(t)?.url;
  assert.equal(u('https://github.com/finek0l/AI-Roundtable\n請大家看'), 'https://github.com/finek0l/AI-Roundtable');
  assert.equal(u('看https://github.com/finek0l/AI-Roundtable請討論'), 'https://github.com/finek0l/AI-Roundtable');
  assert.equal(u('見 https://github.com/a/b.git。'), 'https://github.com/a/b');
  assert.equal(u('https://github.com/a/b/tree/feat/x 這個分支'), 'https://github.com/a/b/tree/feat/x');
  for (const t of ['https://github.com/a/b/pull/8', 'https://github.com/a/b/blob/main/x.js', 'https://evil.com/github.com/a/b', 'https://github.com/a', '沒有網址']) assert.equal(u(t), undefined, t);
});
test('討論用的檔案：說明書先放，測試最後', () => {
  const f = (name, size, pick = true) => ({ name, size, pick });
  const list = [f('README.md', 10, false), f('a.js', 50), f('b.js', 80), f('tests/a.test.js', 30, false), f('LICENSE', 5, false)];
  assert.deepEqual(pickForTalk(list, 400), ['README.md', 'b.js', 'a.js', 'tests/a.test.js']);
  assert.deepEqual(pickForTalk(list, 145), ['README.md', 'b.js', 'a.js']);
});

test('挑檔案時測試檔排最後，點名的仍然優先', () => {
  const files = [{ name: 'tests/big.test.js', text: 'x'.repeat(900) }, { name: 'a.js', text: 'x'.repeat(500) }, { name: 'b.js', text: 'x'.repeat(200) }], n = f => f.text.length;
  assert.deepEqual(pickSource(files, '', 1000, n).files.map(f => f.name), ['a.js', 'b.js']);
  assert.deepEqual(pickSource(files, '改 tests/big.test.js', 1000, n).files.map(f => f.name), ['tests/big.test.js']);
});

const own = { agentId: 'claude', name: 'Claude', taskOf: 'claude', taskName: 'Claude' };
const taken = { ...own, taskOf: 'grok', taskName: 'Grok' };
const legacy = { agentId: 'chatgpt', name: 'ChatGPT' };
const edit = (m, old, neu) => ({ ...m, problems: [], edits: [{ path: 'a.js', old, neu, ok: true }] });

test('工作取原席位，只有換人接手時才加上原名', () => {
  const back = { ...taken, agentId: 'grok', name: 'Grok' };
  for (const [m, id, label] of [
    [own, 'claude', 'Claude'],
    [taken, 'grok', 'Claude（接手 Grok）'],
    [legacy, 'chatgpt', 'ChatGPT'],
    [back, 'grok', 'Grok'],
    [{ agentId: 'claude', name: 'Claude', taskOf: 'grok' }, 'grok', 'Claude'],
  ]) {
    assert.equal(taskId(m), id);
    assert.equal(workLabel(m), label);
  }
});
test('同一人交兩份，改不同位置時兩份都套用', () => {
  const files = [{ name: 'a.js', text: 'one\ntwo\nthree' }];
  const r = combine(files, [edit(own, 'one', '1'), edit(taken, 'three', '3')]);
  assert.deepEqual(r.files, [{ name: 'a.js', text: '1\ntwo\n3' }]);
  assert.deepEqual(r.used, ['Claude', 'Claude（接手 Grok）']);
  assert.deepEqual(r.out, []);
});
test('同一人交兩份，改到同一段時保留第一份並指出接手的那份', () => {
  const files = [{ name: 'a.js', text: 'one\ntwo\nthree' }];
  const r = combine(files, [edit(own, 'two', '2'), edit(taken, 'two', 'II')]);
  assert.deepEqual(r.files, [{ name: 'a.js', text: 'one\n2\nthree' }]);
  assert.deepEqual(r.used, ['Claude']);
  assert.equal(r.out.length, 1);
  assert.match(r.out[0], /^Claude（接手 Grok）：/);
});
test('匯出時自己的工作、接手的工作和舊紀錄各自列出正確標題與負責內容', () => {
  const top = {
    files: [{ name: 'a.js', text: 'one\ntwo\nthree' }],
    work: { owner: 'o', repo: 'r', sha: 'a'.repeat(40), goal: '修改三行', tasks: { claude: '修改第一行', grok: '修改第二行', chatgpt: '修改第三行' } },
  };
  const text = exportWork(top, [edit(own, 'one', '1'), edit(taken, 'two', '2'), edit(legacy, 'three', '3')]);
  assert.deepEqual(text.match(/^## .+\n\n負責：.+$/gm), [
    '## Claude\n\n負責：修改第一行',
    '## Claude（接手 Grok）\n\n負責：修改第二行',
    '## ChatGPT\n\n負責：修改第三行',
  ]);
});
