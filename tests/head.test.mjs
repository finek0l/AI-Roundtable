import test from 'node:test';
import assert from 'node:assert/strict';
import { stripHead } from '../public/rules.js';

const gone = (title, head) => test(`刪除開頭的${title}`, () => assert.equal(stripHead(`${head}我同意這個做法。`, 'Claude'), '我同意這個做法。'));
const kept = (title, text) => test(`保留${title}`, () => assert.equal(stripHead(text, 'Claude'), text));

gone('半形方括號序號', '[#12] ');
gone('全形括號序號', '（#12）');
gone('半形括號序號', '(#12) ');
gone('序號和自己的名字', '[#12 Claude]\n');
gone('序號、自己的名字和輪次', '[#12 Claude，第 2 輪]\n');
gone('方括號名字', '[Claude] ');
gone('名字加全形冒號', 'Claude：');
gone('名字加半形冒號', 'Claude: ');
gone('方括號名字後面的冒號', '[Claude]：');
gone('序號後面再接名字', '[#12] Claude：');
gone('空白和換行後的標籤', '\n  [#12 Claude]\n');

kept('全形括號編號', '（12）第十二點');
kept('半形括號編號', '(12) 第十二點');
kept('數字加右括號的編號', '1) 第一點\n2) 第二點');
kept('數字加句點的編號', '1. 第一點\n2. 第二點');
kept('粗體標題裡的編號', '**重點（一）** 先看成本');
kept('提到別人的標籤', '[#12 Grok] 說得對');
kept('提到別人和輪次的標籤', '[#12 Grok，第 2 輪] 說得對');
kept('名字只有開頭相同的標籤', '[#12 Claude2] 說得對');
kept('空的 JSON 陣列', '[]');
kept('有內容的 JSON 陣列', '[{"level":"必修","file":"a.js","line":"12","problem":"列表 [1] 錯了（見 #3）","fix":"改掉"}]');
kept('數字的 JSON 陣列', '[1, 2]');
kept('內文中間的序號和名字', '我同意 [#12 Claude] 和（#3）');
kept('空字串', '');
