// 把分工成果送上 GitHub：開新分支和 PR。由你按下按鈕才會執行，AI 碰不到這裡。
// 透過 GitHub 官方工具 gh 連線，圓桌不會讀取或保存你的權杖。不會動到 main，也不會合併。
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { combine } from './public/work.js';

export class PublishProblem extends Error {}
const stop = t => { throw new PublishProblem(t); };

// gh(args, input) → { missing, code, out, err }；node(args) 用來檢查語法；redact 用來找機密
export function makePublish(gh, node, redact) {
  async function api(url, body, method = body ? 'POST' : 'GET') {
    const r = await gh(['api', url, '--method', method, ...(body ? ['--input', '-'] : [])], body ? JSON.stringify(body) : '');
    if (r.missing) stop('找不到 GitHub 官方工具（gh）。請照 README 的「讓圓桌送上 GitHub」安裝並登入');
    if (r.late) stop('GitHub 太久沒有回應，請稍後再試');
    if (r.code !== 0) {
      if (/gh auth login|HTTP 401|not logged/i.test(r.err)) stop('還沒登入 GitHub。請在 PowerShell 執行 gh auth login，完成後再試一次');
      if (/HTTP 404|HTTP 403/.test(r.err)) stop('這個 GitHub 帳號沒有權限修改這個專案');
      stop(`GitHub 沒有接受：${redact(r.err || r.out).v.trim().split('\n').at(-1).slice(0, 200) || '原因未知'}`);
    }
    try { return JSON.parse(r.out); } catch { return stop('看不懂 GitHub 的回應，請稍後再試'); }
  }
  // 只檢查語法，不會執行程式
  async function broken(name, text) {
    if (!/\.m?js$/i.test(name)) return false;
    const dir = mkdtempSync(path.join(os.tmpdir(), 'roundtable-check-')), f = path.join(dir, 'check.mjs');
    try { writeFileSync(f, text, { mode: 0o600 }); return (await node(['--check', f])).code !== 0; }
    finally { rmSync(dir, { recursive: true, force: true }); }
  }
  async function build({ owner, repo, sha, goal, said }) {
    if (!/^[\w-]{1,39}$/.test(owner || '') || !/^[\w.-]{1,100}$/.test(repo || '') || /^\.+$/.test(repo) || !/^[0-9a-f]{40}$/.test(sha || '')) stop('專案資料不正確，請重新分工');
    said = (Array.isArray(said) ? said : []).slice(0, 8).map(m => ({ name: String(m?.name || '').slice(0, 40), task: String(m?.task || '').slice(0, 3000), say: String(m?.say || '').slice(0, 3000),
      edits: (Array.isArray(m?.edits) ? m.edits : []).slice(0, 300).map(e => ({ path: String(e?.path || ''), old: String(e?.old || ''), neu: String(e?.neu || '') })) })).filter(m => m.edits.length);
    if (!said.length) stop('沒有可以送出的程式碼');
    // 自動化設定檔會在 GitHub 上執行程式，不讓 AI 的成果直接改到
    const off = said.flatMap(m => m.edits).find(e => /^\.git(hub)?(\/|$)/i.test(e.path) || /[\\\0\r\n]|(^|\/)\.{1,2}(\/|$)|\/\/|^\/|\/$/.test(e.path));
    if (off) stop(`不能送出對「${off.path.slice(0, 80)}」的修改，請先請他改掉`);
    const base = `repos/${owner}/${repo}`, info = await api(base);
    if (!info.permissions?.push) stop('這個 GitHub 帳號沒有權限修改這個專案');
    const tree = await api(`${base}/git/trees/${sha}?recursive=1`);
    if (tree.truncated) stop('專案檔案太多，沒辦法從這裡送出，請改用「匯出成果」');
    const at = new Map(tree.tree.map(f => [f.path, f])), files = [], form = new Map();
    for (const name of new Set(said.flatMap(m => m.edits.map(e => e.path)))) {
      const f = at.get(name); if (!f) continue;
      if (f.type !== 'blob' || f.mode === '120000') stop(`「${name}」不是一般檔案，不能修改`);
      const raw = Buffer.from((await api(`${base}/git/blobs/${f.sha}`)).content, 'base64').toString('utf8');
      const crlf = (raw.match(/\r\n/g) || []).length;
      form.set(name, { bom: raw.startsWith('\uFEFF'), crlf: crlf > 0 && crlf >= (raw.match(/\n/g) || []).length / 2 }); // 送回去時保留原本的換行格式
      files.push({ name, text: raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') });
    }
    const { files: made, used, out } = combine(files, said.map(m => ({ ...m, problems: [] })));
    if (!used.length) stop(`沒有一份能套用：${out.join('／').slice(0, 300)}`);
    const before = new Map(files.map(f => [f.name, f.text])), changed = made.filter(f => before.get(f.name) !== f.text);
    if (!changed.length) stop('套用後跟原本一樣，沒有東西要送');
    for (const f of changed) {
      if (redact(f.text).n > redact(before.get(f.name) || '').n) stop(`「${f.name}」裡疑似有密碼或金鑰，已停止送出`);
      if (await broken(f.name, f.text) && !(before.has(f.name) && await broken(f.name, before.get(f.name)))) stop(`合併後「${f.name}」有語法錯誤，沒有送出。可以請負責的人修正，或改用「匯出成果」交給 Claude`);
    }
    return { base, info, at, form, changed, used, out, said, sha, goal: String(goal || '').slice(0, 500) };
  }
  return {
    // 先檢查一次，讓使用者看到會送出什麼，還不會寫入 GitHub
    async check(b) { const x = await build(b); return { repo: x.info.full_name, public: !x.info.private, files: x.changed.map(f => f.name), used: x.used, out: x.out }; },
    async send(b) {
      const x = await build(b), clean = t => redact(t).v.replace(/@(?=[\w-])/g, '@\u200b'); // 避免在 GitHub 上通知到同名的人
      const title = (clean(x.goal).replace(/\s+/g, ' ').trim() || 'AI 圓桌分工成果').slice(0, 70);
      const body = `> [!WARNING]\n> 這些程式碼由 AI 圓桌撰寫，只檢查過能不能套用和語法，**還沒有實際測試**。合併前請先檢查。\n\n${x.used.map(n => { const m = x.said.find(s => s.name === n); return `## ${clean(n)}\n\n**負責**\n\n${clean(m.task) || '（沒有填寫）'}\n\n**說明**\n\n${clean(m.say) || '（沒有說明）'}`; }).join('\n\n')}${x.out.length ? `\n\n## 沒有放進來的部分\n\n${x.out.map(t => `- ${clean(t)}`).join('\n')}` : ''}`;
      const tree = await api(`${x.base}/git/trees`, { base_tree: x.sha, tree: x.changed.map(f => {
        const k = x.form.get(f.name) || {};
        return { path: f.name, mode: x.at.get(f.name)?.mode || '100644', type: 'blob', content: (k.bom ? '\uFEFF' : '') + (k.crlf ? f.text.replace(/\n/g, '\r\n') : f.text) };
      }) });
      const commit = await api(`${x.base}/git/commits`, { message: `${title}\n\n由 AI 圓桌撰寫：${x.used.join('、')}`, tree: tree.sha, parents: [x.sha] });
      const branch = `roundtable/${new Date().toISOString().slice(0, 10)}-${randomBytes(3).toString('hex')}`;
      await api(`${x.base}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
      const pr = await api(`${x.base}/pulls`, { title, head: branch, base: x.info.default_branch, body });
      if (!/^https:\/\/github\.com\//.test(pr.html_url || '')) stop('已送出，但沒有拿到 PR 網址，請到 GitHub 查看');
      return { url: pr.html_url, used: x.used, out: x.out };
    },
  };
}
