// 把討論、附件放進有限的長度裡。純計算，可以用 node --test 測試
export const bytes = t => Buffer.byteLength(t, 'utf8');
const cutText = (t, n) => t.length <= n ? t : `${t.slice(0, Math.max(0, n - 12))}\n（本則已截斷）`;

// 討論太長時，以整則發言為單位省略較早的，並列出少了哪幾則，讓大家知道自己沒看到什麼
export function fit(body, space) {
  if (body.length <= space) return body;
  const parts = body.split(/\n\n(?=\[#\d+ |\[你先前的發言\]\n|（#\d+）)/), keep = new Array(parts.length).fill(false);
  const room = space - 400, first = cutText(parts[0], Math.min(1500, Math.floor(room / 4)));
  let left = room - first.length; keep[0] = true;
  for (let i = parts.length - 1; i > 0; i--) {
    if (parts[i].length + 2 > left) { if (i === parts.length - 1) { parts[i] = cutText(parts[i], left - 2); keep[i] = true; } break; }
    keep[i] = true; left -= parts[i].length + 2;
  }
  const seqs = parts.filter((_, i) => !keep[i]).flatMap(t => [...t.matchAll(/^(?:\[#(\d+) |（#(\d+)）)/gm)].map(m => m[1] || m[2]));
  const list = seqs.length > 40 ? `#${seqs[0]} 到 #${seqs.at(-1)}，共 ${seqs.length} 則` : seqs.map(n => `#${n}`).join('、');
  const note = `（省略了較早的發言${list ? `：${list}` : ''}。你沒辦法補讀，不要猜測內容，請直接根據看得到的部分回答）`;
  return [first, keep.includes(false) && note, ...parts.filter((_, i) => i && keep[i])].filter(Boolean).join('\n\n');
}

// 依位元組上限縮短：make(n) 產生最多 n 個字的內容
export function underBytes(make, chars, max) {
  let n = chars, t = make(n);
  for (let i = 0; i < 12 && bytes(t) > max; i++) { n = Math.floor(Math.min(t.length, n) * max / bytes(t) * 0.97); t = make(n); }
  return t;
}
