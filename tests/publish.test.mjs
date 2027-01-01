import test from 'node:test';
import assert from 'node:assert/strict';
import { makePublish } from '../publish.mjs';
const SHA = 'a'.repeat(40);
function fake({ push = true, files = { 'a.js': 'const a = 1;\nconst b = 2;\n', 'run.bat': '@echo off\r\necho hi\r\n' }, fail } = {}) {
  const wrote = [];
  const gh = async (args, input) => {
    const url = args[1], body = input ? JSON.parse(input) : null, ok = v => ({ code: 0, out: JSON.stringify(v), err: '' });
    if (fail) return fail;
    if (body) { wrote.push([url, body]); return ok({ sha: 'c'.repeat(40), html_url: 'https://github.com/o/r/pull/9' }); }
    if (url === 'repos/o/r') return ok({ full_name: 'o/r', default_branch: 'main', permissions: { push } });
    if (url.includes('/git/trees/')) return ok({ tree: Object.keys(files).map(p => ({ path: p, type: 'blob', mode: p.endsWith('.bat') ? '100755' : '100644', sha: p })) });
    return ok({ content: Buffer.from(files[url.split('/git/blobs/')[1]]).toString('base64') });
  };
  const node = async args => { const { spawnSync: run } = await import('node:child_process'); return { code: run(process.execPath, args).status }; };
  return { wrote, p: makePublish(gh, node, t => ({ v: t.replace(/SECRET\w*/g, 'X'), n: (t.match(/SECRET/g) || []).length })) };
}
const by = (name, path, old, neu) => ({ name, task: '工作', say: '說明 @someone', edits: [{ path, old, neu }] });
const req = said => ({ owner: 'o', repo: 'r', sha: SHA, goal: '目標', said });

test('檢查時不寫入；送出時只開新分支和 PR', async () => {
  const { p, wrote } = fake(), b = req([by('A', 'a.js', 'const a = 1;', 'const a = 3;'), by('B', 'run.bat', 'echo hi', 'echo yo')]);
  assert.deepEqual((await p.check(b)).files, ['a.js', 'run.bat']); assert.equal(wrote.length, 0);
  assert.equal((await p.send(b)).url, 'https://github.com/o/r/pull/9');
  assert.deepEqual(wrote.map(w => w[0]), ['repos/o/r/git/trees', 'repos/o/r/git/commits', 'repos/o/r/git/refs', 'repos/o/r/pulls']);
  assert.match(wrote[2][1].ref, /^refs\/heads\/roundtable\//); assert.equal(wrote[0][1].base_tree, SHA);
  assert.deepEqual(wrote[0][1].tree[1], { path: 'run.bat', mode: '100755', type: 'blob', content: '@echo off\r\necho yo\r\n' });
  assert.ok(!wrote[3][1].body.includes('@someone'));
});
test('衝突的那一份不放，其他照送', async () => {
  const r = await fake().p.check(req([by('A', 'a.js', 'const a = 1;', 'const a = 3;'), by('B', 'a.js', 'const a = 1;', 'const a = 4;')]));
  assert.deepEqual(r.used, ['A']); assert.match(r.out[0], /^B：/);
});
test('擋下危險或壞掉的內容，而且不寫入', async () => {
  for (const [said, why] of [
    [by('A', '.github/workflows/x.yml', '', 'on: push'), /不能送出/], [by('A', '../x.js', '', 'x'), /不能送出/],
    [by('A', 'a.js', 'const a = 1;', 'const a = ;'), /語法錯誤/], [by('A', 'a.js', 'const a = 1;', 'const a = "SECRETabc";'), /密碼或金鑰/],
    [by('A', 'a.js', '', 'x'), /沒有一份能套用/]]) {
    const { p, wrote } = fake(); await assert.rejects(p.send(req([said])), why); assert.equal(wrote.length, 0);
  }
});
test('沒有權限、沒登入、沒安裝時說清楚', async () => {
  const b = req([by('A', 'a.js', 'const a = 1;', 'const a = 3;')]);
  await assert.rejects(fake({ push: false }).p.send(b), /沒有權限/);
  await assert.rejects(fake({ fail: { missing: true } }).p.send(b), /找不到 GitHub 官方工具/);
  await assert.rejects(fake({ fail: { code: 4, out: '', err: 'To get started with GitHub CLI, please run:  gh auth login' } }).p.send(b), /還沒登入/);
});

test('同一人交兩份，檢查和 PR 內文都保留各自的工作與說明', async () => {
  const { p, wrote } = fake(), b = req([
    { ...by('Claude', 'a.js', 'const a = 1;', 'const a = 3;'), task: '調整第一個常數', say: '把第一個值改成三' },
    { ...by('Claude（接手 Grok）', 'a.js', 'const b = 2;', 'const b = 4;'), task: '調整第二個常數', say: '把第二個值改成四' },
  ]);
  const r = await p.check(b);
  assert.deepEqual(r.used, ['Claude', 'Claude（接手 Grok）']);
  assert.deepEqual(r.out, []);
  assert.equal(wrote.length, 0);
  await p.send(b);
  const body = wrote.find(([url]) => url === 'repos/o/r/pulls')[1].body;
  assert.match(body, /Claude（接手 Grok）/);
  assert.match(body, /調整第一個常數/);
  assert.match(body, /把第一個值改成三/);
  assert.match(body, /調整第二個常數/);
  assert.match(body, /把第二個值改成四/);
});
test('同一人交兩份有衝突時，只採用第一份並指出接手的那份', async () => {
  const r = await fake().p.check(req([
    by('Claude', 'a.js', 'const a = 1;', 'const a = 3;'),
    by('Claude（接手 Grok）', 'a.js', 'const a = 1;', 'const a = 4;'),
  ]));
  assert.deepEqual(r.used, ['Claude']);
  assert.equal(r.out.length, 1);
  assert.match(r.out[0], /^Claude（接手 Grok）：/);
});
