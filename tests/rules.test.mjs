import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, shouldStop } from '../public/rules.js';
const say = (id, o = {}) => ({ id, name: id, done: false, enough: false, error: false, ...o });
const D = { done: true };

test('標記優先，而且不會顯示出來', () => {
  assert.deepEqual(judge('同意 #5。\n[無補充]', { round: 2 }), { text: '同意 #5。', done: true, enough: false, more: false, soft: false });
  assert.deepEqual(judge('同意，沒有其他補充。\n[有補充]', { round: 2 }), { text: '同意，沒有其他補充。', done: false, enough: false, more: true, soft: false });
  assert.deepEqual(judge('雖然我反對部分細節，但已經說完。\n[無補充]', { round: 2 }), { text: '雖然我反對部分細節，但已經說完。', done: true, enough: false, more: false, soft: false });
  assert.deepEqual(judge('可以。\n[不需討論]', { round: 1 }), { text: '可以。', done: false, enough: true, more: false, soft: false });
  assert.deepEqual(judge('我反對，這裡有遺漏。\n[有補充]', { round: 1 }), { text: '我反對，這裡有遺漏。', done: false, enough: false, more: false, soft: false });
});
test('第 2 輪起沒寫標記時的 soft 判斷', () => {
  for (const t of ['我反對這個做法。', '我不同意這一點。', '同意 #218，但有一個漏洞：失敗紀錄也有序號。', '這個方案缺少錯誤處理。']) {
    const r = judge(t, { round: 2 });
    assert.equal(r.more, false, t);
    assert.equal(r.soft, true, t);
  }
  for (const t of ['建議把按鈕移到右上角。', '這裡有一個修正：標題文字對齊。', '這個設計有一個問題需要確認。', '這個按鈕要放左邊還是右邊？']) {
    const r = judge(t, { round: 2 });
    assert.equal(r.more, false, t);
    assert.equal(r.soft, false, t);
  }
  for (const t of ['我不反對這個方案，建議把標題改短一點。', '這份草稿沒有遺漏，建議把標題改短一點。']) {
    const r = judge(t, { round: 2 });
    assert.equal(r.done, false, t);
    assert.equal(r.soft, false, t);
  }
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
const sayNew = (id, o = {}) => say(id, { more: false, soft: false, ...o });
test('第 2 輪起有 more 就不停；單輪只有 soft 不停，連續兩輪只有 soft 就停', () => {
  assert.equal(shouldStop({ round: 2, seats: 3, says: [sayNew('a'), sayNew('b'), sayNew('c', { more: true })] }), null);
  assert.equal(shouldStop({ round: 3, seats: 3, says: [sayNew('a'), sayNew('b', { more: true }), sayNew('c')], before: [sayNew('a', { soft: true }), sayNew('b'), sayNew('c')] }), null);
  assert.equal(shouldStop({ round: 2, seats: 3, says: [sayNew('a'), sayNew('b', { soft: true }), sayNew('c')] }), null);
  assert.equal(shouldStop({ round: 3, seats: 3, says: [sayNew('a'), sayNew('b', { soft: true }), sayNew('c')], before: [sayNew('a', { more: true }), sayNew('b'), sayNew('c')] }), null);
  const stop = shouldStop({ round: 3, seats: 3, says: [sayNew('a'), sayNew('b', { soft: true }), sayNew('c')], before: [sayNew('a', { soft: true }), sayNew('b'), sayNew('c')] });
  assert.ok(stop?.why);
});
test('第 3 輪起兩席連續兩輪只剩同一位有意見也會停', () => {
  const two = id => ['a', 'b'].map(x => sayNew(x, x === id ? { more: true } : {}));
  const stop = shouldStop({ round: 3, seats: 2, says: two('a'), before: two('a') });
  assert.ok(stop?.why);
  assert.match(stop.why, /a/);
  assert.equal(shouldStop({ round: 3, seats: 2, says: two('b'), before: two('a') }), null);
});
test('沒有人 more 或 soft 時即使 done 為 false 也停；全部失敗或人沒到齊回 null', () => {
  assert.ok(shouldStop({ round: 2, seats: 2, says: [sayNew('a', { done: false }), sayNew('b', { done: false })] })?.why);
  assert.equal(shouldStop({ round: 2, seats: 3, says: [sayNew('a'), sayNew('b')] }), null);
  assert.equal(shouldStop({ round: 2, seats: 2, says: [sayNew('a', { error: true }), sayNew('b', { error: true })] }), null);
});
