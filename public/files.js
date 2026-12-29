// 在瀏覽器裡把檔案轉成文字。檔案本身不會離開這台電腦，只有轉出來的文字會參與討論。
const MB = 1024 * 1024;
export const MAX_FILE = 25 * MB, MAX_TEXT = 200_000;
const TEXT = /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|js|mjs|ts|tsx|jsx|py|java|c|h|cpp|hpp|cs|go|rs|rb|php|sh|bat|ps1|sql|ya?ml|toml|ini|log|srt|vtt|tex|r|m|kt|swift)$/i;
const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;
export const ACCEPT = '.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.tsv,.json,.xml,.html,.css,.js,.ts,.py,.java,.c,.h,.cpp,.cs,.go,.rs,.sql,.yaml,.yml,.log,.srt,.tex,.png,.jpg,.jpeg,.webp,.gif,.bmp';

export async function toText(file, describe) {
  if (file.size > MAX_FILE) throw new Error('檔案超過 25 MB');
  if (!file.size) throw new Error('這是空白檔案');
  const name = file.name;
  let text, note = '';
  if (/\.pdf$/i.test(name)) ({ text, note } = await pdf(file));
  else if (/\.docx$/i.test(name)) text = await docx(file);
  else if (/\.pptx$/i.test(name)) text = await pptx(file);
  else if (/\.xlsx$/i.test(name)) text = await xlsx(file);
  else if (/\.(doc|ppt|xls)$/i.test(name)) throw new Error('舊版 Office 格式，請先另存為 .docx、.pptx 或 .xlsx');
  else if (IMAGE.test(name) || /^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) { const r = await describe(await shrink(file)); text = r.text; note = `由 ${r.by} 讀成文字`; }
  else if (TEXT.test(name) || file.type.startsWith('text/')) text = decode(new Uint8Array(await file.arrayBuffer()));
  else throw new Error('不支援這種檔案格式');
  text = text.replace(/\0/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  if (!text) throw new Error(/\.pdf$/i.test(name) ? '這份 PDF 沒有文字，可能是掃描檔。請把需要的頁面截圖後上傳' : '讀不到文字內容');
  if (text.length > MAX_TEXT) { text = text.slice(0, MAX_TEXT); note = [note, `太長，只保留前 ${MAX_TEXT / 10000} 萬字`].filter(Boolean).join('，'); }
  return { name, text, note };
}

function decode(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { /* 可能是舊的繁體中文檔 */ }
  return new TextDecoder('big5').decode(b);
}

async function shrink(file) {
  let img; try { img = await createImageBitmap(file); } catch { throw new Error('打不開這張圖片'); }
  const k = Math.min(1, 2000 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88).split(',')[1]; // 重新編碼，也會去掉拍攝地點等隱藏資訊
}

async function pdf(file) {
  const lib = await import('./vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: '/vendor/cmaps/', cMapPacked: true, isEvalSupported: false, disableFontFace: true, useWasm: false, verbosity: 0 });
  let doc;
  try { doc = await task.promise; }
  catch (e) { throw new Error(e?.name === 'PasswordException' ? '這份 PDF 有密碼，請先解除密碼' : '打不開這份 PDF'); }
  const out = []; let size = 0, blank = 0, stop = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i), c = await page.getTextContent();
    const t = c.items.map(x => (x.str ?? '') + (x.hasEOL ? '\n' : '')).join('').trim();
    page.cleanup();
    if (!t) { blank++; continue; }
    out.push(`〔第 ${i} 頁〕\n${t}`);
    if ((size += t.length) > MAX_TEXT) { stop = i; break; }
  }
  const total = doc.numPages; await task.destroy();
  return { text: out.join('\n\n'), note: [`${total} 頁`, blank && out.length && `${blank} 頁沒有文字`, stop && stop < total && `讀到第 ${stop} 頁`].filter(Boolean).join('，') };
}

/* ---------- Office 檔案：本質是 zip 包著 XML ---------- */
async function unzip(file) {
  const b = new Uint8Array(await file.arrayBuffer()), v = new DataView(b.buffer);
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('檔案損壞，或有密碼保護');
  const map = new Map(); let p = v.getUint32(e + 16, true), budget = 60 * MB;
  for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
    const nl = v.getUint16(p + 28, true);
    map.set(new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return { names: [...map.keys()], async xml(name) {
    const f = map.get(name); if (!f) return null;
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = b.subarray(s, s + f.size);
    const src = f.method ? new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : new Blob([raw]).stream();
    const parts = []; for (const r = src.getReader(); ;) { const { value, done } = await r.read(); if (done) break; if ((budget -= value.length) < 0) throw new Error('解壓縮後的內容太大'); parts.push(value); }
    return new DOMParser().parseFromString(await new Blob(parts).text(), 'application/xml');
  } };
}
const kids = (n, name) => [...n.getElementsByTagNameNS('*', name)];
const attr = (n, name) => n.getAttribute(name) ?? [...n.attributes].find(a => a.localName === name)?.value;
const para = p => [...p.getElementsByTagNameNS('*', '*')].map(n => n.localName === 't' ? n.textContent : n.localName === 'tab' && n.parentNode.localName === 'r' ? '\t' : n.localName === 'br' ? '\n' : '').join('');

async function docx(file) {
  const z = await unzip(file), d = await z.xml('word/document.xml');
  if (!d) throw new Error('這不是正常的 Word 檔');
  const walk = n => [...n.children].flatMap(c => {
    if (c.localName === 'p') return [para(c)];
    if (c.localName === 'tbl') return [...c.children].filter(r => r.localName === 'tr').map(r => [...r.children].filter(x => x.localName === 'tc').map(x => walk(x).join(' ').trim()).join(' | '));
    return ['sdt', 'sdtContent', 'ins', 'customXml'].includes(c.localName) ? walk(c) : [];
  });
  return walk(kids(d, 'body')[0]).join('\n');
}

async function pptx(file) {
  const z = await unzip(file), num = s => Number(s.match(/(\d+)\.xml$/)[1]), out = [];
  for (const [i, s] of z.names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b)).entries()) {
    const text = kids(await z.xml(s), 'p').map(para).filter(t => t.trim()).join('\n');
    const rel = await z.xml(s.replace('slides/', 'slides/_rels/') + '.rels');
    const note = rel && kids(rel, 'Relationship').map(r => attr(r, 'Target')).find(t => /notesSlide\d+\.xml$/.test(t));
    const memo = note && await z.xml(`ppt/notesSlides/${note.split('/').pop()}`);
    const extra = memo ? kids(memo, 'p').map(para).filter(t => t.trim() && !/^\d+$/.test(t.trim())).join('\n') : '';
    if (text || extra) out.push(`〔第 ${i + 1} 張投影片〕\n${text}${extra ? `\n備忘稿：${extra}` : ''}`);
  }
  return out.join('\n\n');
}

async function xlsx(file) {
  const z = await unzip(file), wb = await z.xml('xl/workbook.xml');
  if (!wb) throw new Error('這不是正常的 Excel 檔');
  const ss = await z.xml('xl/sharedStrings.xml'), strings = ss ? kids(ss, 'si').map(s => kids(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const st = await z.xml('xl/styles.xml'), custom = new Map(st ? kids(st, 'numFmt').map(f => [attr(f, 'numFmtId'), attr(f, 'formatCode')]) : []);
  const xfs = st ? [...(kids(st, 'cellXfs')[0]?.children || [])].map(x => { const id = attr(x, 'numFmtId'), f = (custom.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return (id >= 14 && id <= 22) || /[yd]/i.test(f); }) : [];
  const base = kids(wb, 'workbookPr')[0] && ['1', 'true'].includes(attr(kids(wb, 'workbookPr')[0], 'date1904')) ? 24107 : 25569;
  const rels = new Map(kids(await z.xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [attr(r, 'Id'), attr(r, 'Target')]));
  const out = []; let size = 0;
  for (const s of kids(wb, 'sheet')) {
    const t = rels.get([...s.attributes].find(a => a.localName === 'id')?.value) || '', d = await z.xml(t.startsWith('/') ? t.slice(1) : `xl/${t}`);
    if (!d) continue;
    const rows = [];
    for (const r of kids(d, 'row')) {
      const cells = [];
      for (const c of kids(r, 'c')) {
        const col = [...(attr(c, 'r') || '').replace(/\d/g, '')].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1, type = attr(c, 't'), raw = kids(c, 'v')[0]?.textContent ?? '';
        let v = type === 's' ? strings[raw] ?? '' : type === 'inlineStr' ? kids(c, 't').map(x => x.textContent).join('') : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : raw;
        if (!type || type === 'n') { if (raw && xfs[attr(c, 's')] && Number(raw) > 0 && Number(raw) < 2958466) { const iso = new Date(Math.round((raw - base) * 864e5)).toISOString(); v = raw % 1 ? iso.slice(0, 16).replace('T', ' ') : iso.slice(0, 10); } else if (raw) v = String(Number(Number(raw).toPrecision(15))); }
        if (col >= 0 && col < 300) cells[col] = String(v).replace(/\s*\n\s*/g, ' '); else cells.push(v);
      }
      const l = Array.from(cells, x => x ?? '').join('\t').trimEnd();
      if (l) { rows.push(`${attr(r, 'r') || ''}\t${l}`); if ((size += l.length) > MAX_TEXT) break; }
    }
    if (rows.length) out.push(`〔工作表：${attr(s, 'name')}〕（每列開頭是列號）\n${rows.join('\n')}`);
    if (size > MAX_TEXT) break;
  }
  return out.join('\n\n');
}
