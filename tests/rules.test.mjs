import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, shouldStop } from '../public/rules.js';
const say = (id, o = {}) => ({ id, name: id, done: false, enough: false, error: false, ...o });
const D = { done: true };

test('標記優先，而且不會顯示出來', () => {
  assert.deepEqual(judge('同意 #5。\n[無補充]', { round: 2 }), { text: '同意 #5。', done: true, enough: false });
  assert.equal(judge('同意，沒有其他補充。\n[有補充]', { round: 2 }).done, false);
  assert.equal(judge('可以。\n[不需討論]', { round: 1 }).enough, true);
});
test('沒寫標記時，只有純附和才算沒有新論點', () => {
  for (const t of ['可以。', '依你的要求，這題由 Claude 回答，我不再補充。', '同意 Claude #214 的完整分工與摺疊方式，我負責 reader.js，可直接進入分工實作。']) assert.equal(judge(t, { round: 3 }).done, true, t);
  for (const t of ['同意 #218，但有一個漏洞：失敗紀錄也有序號。', '我反對這個做法。', '同意，另外要先確認版本。', '不再補充規格，但反對現在開工。']) assert.equal(judge(t, { round: 3 }).done, false, t);
});
test('跟自己上一則一樣就算沒有新論點', () => assert.equal(judge('我的看法還是維持原本那一套完整做法', { round: 4, previous: '我的看法還是維持原本那一套完整做法' }).done, true));
test('這一輪還沒講完不能停', () => assert.equal(shouldStop({ round: 2, seats: 4, says: [say('a', D), say('b', D), say('c', D)] }), null));
test('最後一位反對時不能停', () => assert.equal(shouldStop({ round: 2, seats: 4, says: [say('a', D), say('b', D), say('c', D), say('d')] }), null));
test('全部沒有新論點就停；失敗的人不算同意也不擋', () => {
  assert.ok(shouldStop({ round: 2, seats: 3, says: [say('a', D), say('b', D), say('c', D)] }));
  assert.ok(shouldStop({ round: 2, seats: 3, says: [say('a', D), say('b', D), say('c', { error: true })] }));
  assert.equal(shouldStop({ round: 2, seats: 2, says: [say('a', { error: true }), say('b', { error: true })] }), null);
});
test('連續兩輪只剩同一位有意見才停', () => {
  const one = id => ['a', 'b', 'c', 'd'].map(x => say(x, x === id ? {} : D));
  assert.match(shouldStop({ round: 3, seats: 4, says: one('d'), before: one('d') }).why, /d 有意見/);
  assert.equal(shouldStop({ round: 3, seats: 4, says: one('d'), before: one('c') }), null);
});
test('第一輪要每位都簡短答完才停', () => {
  assert.equal(shouldStop({ round: 1, seats: 2, says: [say('a', { enough: true }), say('b', { enough: true })] }).skipSummary, true);
  assert.equal(shouldStop({ round: 1, seats: 2, says: [say('a', { enough: true }), say('b')] }), null);
});
