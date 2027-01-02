// 把討論紀錄轉成 Markdown 備份。純計算，不改傳入的資料，可以用 node --test 測試
const stamp = at => {
  const p = n => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}:${p(at.getMinutes())}:${p(at.getSeconds())}`;
};

// 圍欄要比內容裡最長的連續反引號再長，區塊才不會被內容提前關掉
const fence = text => {
  const n = (text.match(/`+/g) || []).reduce((m, s) => Math.max(m, s.length), 0);
  const tick = '`'.repeat(Math.max(3, n + 1));
  return `${tick}\n${text.endsWith('\n') ? text : `${text}\n`}${tick}`;
};

const fileBlock = f => {
  const lines = [`### 附件：${f.name}${f.off ? '（不再參考）' : ''}`];
  if (f.note) lines.push(f.note);
  if (!f.open) lines.push('', fence(f.text || ''));
  return lines.join('\n');
};

export function backupText(log, at = new Date()) {
  const out = ['# AI 圓桌備份', '', `- 時間：${stamp(at)}`];
  for (const m of log) {
    if (m.live || m.who === 'note') continue;
    const name = m.who === 'summary' ? `討論整理${m.name ? ` ${m.name}` : ''}` : (m.name || '');
    out.push('', `## #${m.seq ?? ''} ${name}${m.round ? `（第 ${m.round} 輪）` : ''}${m.model ? `｜${m.model}` : ''}`);
    if (m.error) out.push('', `發言失敗：${m.error}`);
    const body = m.job && m.raw ? m.raw : (m.text || '');
    if (body) out.push('', body);
    for (const f of m.files || []) out.push('', fileBlock(f));
  }
  return `${out.join('\n')}\n`;
}
