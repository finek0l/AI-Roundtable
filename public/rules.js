// 什麼時候可以提早結束。這裡只有純規則，不碰畫面和網路，可以用 node --test 測試
const END = '[。.\\s]*$';
const NONE = new RegExp(`[\\[［【「]\\s*無補充\\s*[\\]］】」]${END}`), MORE = new RegExp(`[\\[［【「]\\s*有補充\\s*[\\]］】」]${END}`), QUICK = new RegExp(`[\\[［【「]\\s*不需討論\\s*[\\]］】」]${END}`);
const TURN = /但|不過|然而|反對|不同意|漏|缺|補充一|補一|另外|另補|建議|修正|應該|應改|問題|風險|\?|？/;

// 讀出發言結尾的標記。以標記為準；沒寫標記時，只有很短、純附和、沒有任何轉折的才算沒有新論點
export function judge(text, { round, previous = '', short = false } = {}) {
  const clean = text.replace(NONE, '').replace(MORE, '').replace(QUICK, '').trim();
  const out = { text: clean || '沒有其他補充。', done: false, enough: false };
  if (round === 1) out.enough = QUICK.test(text) || NONE.test(text) || (clean.length <= (short ? 40 : 160) && !MORE.test(text) && !/反對|不同意|不認同/.test(clean));
  if (round >= 2 && !MORE.test(text)) {
    const turn = TURN.test(clean.replace(/(沒有|無|不再)[^。]{0,8}補充[^。，,；;]*/g, ''));
    const agree = /^(同意|接受|認可|贊成|沒有|無|不再|依你的要求|依使用者)/.test(clean) || /(沒有|無|不再)[^。]{0,8}補充/.test(clean);
    out.done = NONE.test(text) || (!!clean && clean === previous) || (!turn && (clean.length <= 12 || (clean.length <= 100 && agree)));
  }
  return out;
}

// says：同一輪裡每位的發言 {id, name, done, enough, error}；before：上一輪的
export function shouldStop({ round, seats, says, before = [] }) {
  if (says.length < seats) return null;                       // 這一輪還沒全部講完
  const ok = says.filter(s => !s.error);
  if (!ok.length) return null;
  if (round === 1) return ok.every(s => s.enough) ? { why: '這題大家都已簡短答完', skipSummary: true } : null;
  const left = ok.filter(s => !s.done);
  if (!left.length) return { why: '大家都沒有新的論點了' };
  // 連續兩輪都只剩同一位在說：他的意見大家已經看過也回應過，交給整理，不再繞下去
  const last = before.filter(s => !s.error && !s.done);
  if (round >= 3 && ok.length >= 3 && left.length === 1 && last.length === 1 && last[0].id === left[0].id) return { why: `連續兩輪只剩 ${left[0].name} 有意見，已留給討論整理` };
  return null;
}
