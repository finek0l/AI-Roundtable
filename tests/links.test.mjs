// 測試 public/links.js 的 findLinks。約定以外的行為不在這裡測。
import test from 'node:test';
import assert from 'node:assert/strict';
import { findLinks } from '../public/links.js';

function check(text, urls) {
  const got = findLinks(text);
  for (const item of got) assert.equal(text.slice(item.start, item.end), item.url);
  let from = 0;
  const expect = urls.map(url => {
    const start = text.indexOf(url, from);
    assert.ok(start >= 0, url);
    from = start + url.length;
    return { start, end: start + url.length, url };
  });
  assert.deepEqual(got, expect);
}

test('沒有網址時回傳空陣列', () => {
  check('這段話沒有連結，只有普通文字。', []);
  check('', []);
});

test('只有一個網址時回傳它的起訖位置', () => {
  check('請看 https://example.com/docs 即可', ['https://example.com/docs']);
});

test('同一段有多個網址時依出現順序回傳', () => {
  check(
    '先看 http://one.example/a 再看 https://two.example/b 最後',
    ['http://one.example/a', 'https://two.example/b'],
  );
  check(
    '先看 https://one.example/a。再看 https://two.example/b。',
    ['https://one.example/a', 'https://two.example/b'],
  );
});

test('大寫的 HTTPS:// 也要辨識並保留原文', () => {
  check('開啟 HTTPS://example.com/Docs 這裡', ['HTTPS://example.com/Docs']);
});

test('帶有查詢參數的網址要完整保留', () => {
  check(
    '搜尋 https://example.com/search?q=roundtable&page=2 的結果',
    ['https://example.com/search?q=roundtable&page=2'],
  );
});

test('網址裡的 #12 要完整保留', () => {
  check('文件在 https://example.com/guide#12 裡', ['https://example.com/guide#12']);
});

test('網址緊接「的說明」「。」「，」「）」時在標點前結束', () => {
  check('詳見https://example.com的說明', ['https://example.com']);
  check('網址是https://example.com。', ['https://example.com']);
  check('網址是https://example.com，下一句', ['https://example.com']);
  check('網址是https://example.com）就好', ['https://example.com']);
});

test('網址結尾的半形句點和逗號要去掉', () => {
  check('請看 https://example.com.', ['https://example.com']);
  check('請看 https://example.com,謝謝', ['https://example.com']);
});

test('網址裡成對的括號要保留', () => {
  check(
    '說明見 https://zh.wikipedia.org/wiki/Test_(2024) 這裡',
    ['https://zh.wikipedia.org/wiki/Test_(2024)'],
  );
});

test('整個網址被括號包住時去掉結尾的括號', () => {
  check('請看 (https://example.com/a) 的內容', ['https://example.com/a']);
});

test('粗體星號包住的網址要去掉結尾星號', () => {
  check('重點是 **https://example.com/a** 請看', ['https://example.com/a']);
});

test('Markdown 連結只回傳括號裡的網址', () => {
  check('請看 [說明](https://example.com/docs)', ['https://example.com/docs']);
  check(
    '對照 [https://skip.example/old](https://example.com/new)',
    ['https://example.com/new'],
  );
});

test('javascript:、data:、file:、ftp://、www、緊接字母或數字、帳號密碼和只有 https:// 都回傳空陣列', () => {
  for (const text of [
    'javascript:alert(1)',
    'data:text/plain,hello',
    'file:///tmp/a.txt',
    'ftp://example.com/a',
    'www.example.com',
    'xhttps://example.com',
    '3https://example.com',
    'https://a@b.com',
    'https://',
  ]) check(text, []);
});

test('單行反引號裡的網址要略過，後面的一般網址仍要找到', () => {
  check(
    '請看 `https://skip.example/a` 之後再看 https://keep.example/b 即可',
    ['https://keep.example/b'],
  );
});

test('完整程式碼區塊裡的網址要略過，區塊後面的網址仍要找到', () => {
  check([
    '區塊前 https://before.example/a',
    '```',
    'https://inside.example/b',
    '```',
    '區塊後 https://after.example/c',
  ].join('\n'), ['https://before.example/a', 'https://after.example/c']);
});

test('沒有結尾的程式碼區塊要略過到文字最後', () => {
  check([
    '區塊前 https://before.example/a',
    '```',
    'https://inside.example/b',
    '還有 https://tail.example/c',
  ].join('\n'), ['https://before.example/a']);
});
