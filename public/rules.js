// 什麼時候可以提早結束。這裡只有純規則，不碰畫面和網路，可以用 node --test 測試
const END = '[。.\\s]*$';
const NONE = new RegExp(`[\\[［【「]\\s*無補充\\s*[\\]］】」]${END}`), MORE = new RegExp(`[\\[［【「]\\s*有補充\\s*[\\]］】」]${END}`), QUICK = new RegExp(`[\\[［【「]\\s*不需討論\\s*[\\]］】」]${END}`);
const TURN = /但|不過|然而|反對|不同意|漏|缺|補充一|補一|另外|另補|建議|修正|應該|應改|問題|風險|\?|？/;
const OBJECT = /反對|不同意|漏|缺/, NOT_OBJECT = /(不|沒有?|無|未)(再|會|任何|什麼|明顯|重大|其他)*(反對|遺漏|缺漏|疏漏|缺|漏)/g;

// 讀出發言結尾的標記。以標記為準；沒寫標記時，只有很短、純附和、沒有任何轉折的才算沒有新論點
export function judge(text, { round, previous = '', short = false } = {}) {
  const clean = text.replace(NONE, '').replace(MORE, '').replace(QUICK, '').trim();
  const out = { text: clean || '沒有其他補充。', done: false, enough: false, more: round >= 2 && MORE.test(text), soft: false };
  if (round === 1) out.enough = QUICK.test(text) || NONE.test(text) || (clean.length <= (short ? 40 : 160) && !MORE.test(text) && !/反對|不同意|不認同/.test(clean));
  if (round >= 2 && !MORE.test(text)) {
    const turn = TURN.test(clean.replace(/(沒有|無|不再)[^。]{0,8}補充[^。，,；;]*/g, ''));
    const agree = /^(同意|接受|認可|贊成|沒有|無|不再|依你的要求|依使用者)/.test(clean) || /(沒有|無|不再)[^。]{0,8}補充/.test(clean);
    out.done = NONE.test(text) || (!!clean && clean === previous) || (!turn && (clean.length <= 12 || (clean.length <= 100 && agree)));
    // 沒寫標記，但看起來還有異議
    out.soft = !out.done && !QUICK.test(text) && OBJECT.test(clean.replace(NOT_OBJECT, ''));
  }
  return out;
}

// 去掉 AI 在開頭模仿的平台標籤和自己的名字。一般編號、提到別人的標籤和 JSON 陣列都要保留
export function stripHead(text, name) {
  const tag = text.match(/^\s*(?:\[#\d+(?:\s+([^\]\n]+))?\]|（#\d+）|\(#\d+\))\s*/);
  const own = tag && (tag[1] === undefined || tag[1].replace(/，第\s*\d+\s*輪$/, '').trim() === name);
  const out = own ? text.slice(tag[0].length) : text, rest = out.trimStart();
  const head = [`[${name}]`, `${name}：`, `${name}:`].find(h => rest.startsWith(h));
  return head ? rest.slice(head.length).replace(/^[：:\s]+/, '') : out;
}

// 舊紀錄沒有 more，以 !done 代替
const more = s => s.more ?? !s.done;

// says：同一輪裡每位的發言 {id, name, done, enough, more, soft, error}；before：上一輪的。回傳 null 代表不停
export function shouldStop({ round, seats, says, before = [] }) {
  if (says.length < seats) return null;                       // 這一輪還沒全部講完
  const ok = says.filter(s => !s.error);
  if (!ok.length) return null;
  if (round === 1) return ok.every(s => s.enough) ? { why: '這題大家都已簡短答完', skipSummary: true } : null;
  const left = ok.filter(s => more(s) || s.soft);
  if (!left.length) return { why: '大家都沒有新的論點了' };
  // 連續兩輪都只剩同一位在說：他的意見大家已經看過也回應過，交給整理，不再繞下去
  const last = before.filter(s => !s.error && (more(s) || s.soft));
  if (round >= 3 && left.length === 1 && last.length === 1 && last[0].id === left[0].id) return { why: `連續兩輪只剩 ${left[0].name} 有意見，已留給討論整理` };
  // 沒有人明確表示有補充，只是語氣像有異議：最多續一輪
  if (!left.some(more) && last.length && !last.some(more)) return { why: '連續兩輪都沒有人提出明確的新論點' };
  return null;
}
