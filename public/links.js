// 只辨識網址，保留原文的起訖位置，不碰畫面。
export function findLinks(text) {
  const links = [];
  // [網址](網址) 前面那個只是顯示文字，整段跳過，只取括號裡的
  const token = /\[https?:\/\/[^\]\s]*\](?=\()|```[\s\S]*?(?:```|$)|`[^`\r\n]*`|(?<![a-z\d])https?:\/\/[^\x00-\x20\x7f-\uffff<>"`]*/gi;
  for (const x of text.matchAll(token)) {
    if (/^[`\[]/.test(x[0])) continue;
    const start = x.index;
    let end = start, round = 0, square = 0;
    // 記住最後一個應保留的字，句尾標點和多出的右括號都不算。
    for (let i = start; i < start + x[0].length; i++) {
      const c = text[i];
      if (c === '(') round++;
      if (c === '[') square++;
      if (c === ')') { if (!round) continue; round--; }
      if (c === ']') { if (!square) continue; square--; }
      if (!".,;:!?'*".includes(c)) end = i + 1;
    }
    const url = text.slice(start, end);
    try {
      const u = new URL(url);
      if (u.username || u.password) continue;
      links.push({ start, end, url });
    } catch { /* 無效的網址保留為純文字 */ }
  }
  return links;
}
