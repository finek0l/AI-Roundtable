import test from 'node:test';
import assert from 'node:assert/strict';
import { clashes, pickSource, readPlan } from '../public/work.js';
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
