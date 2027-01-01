// 讀取公開的 GitHub 專案。只連 GitHub 官方網址、只讀取，不需要也不保存任何權杖。
const API = process.env.GITHUB_API || 'https://api.github.com', RAW = process.env.GITHUB_RAW || 'https://raw.githubusercontent.com';
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|exe|dll|woff2?|ttf|otf|mp[34]|bcmap|wasm)$/i;
const NOISE = /(^|\/)(node_modules|vendor|dist|build)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|LICENSE[^/]*|\.gitignore)$|\.min\.m?js$/i;
const MAX_FILES = 60;
export class GitHubProblem extends Error {}

async function get(url, type, retry = true) {
  let r;
  try { r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'ai-roundtable', Accept: type } }); }
  catch { throw new GitHubProblem('連不上 GitHub，請檢查網路或網址'); }
  if (r.status === 404) throw new GitHubProblem('找不到這個專案或分支。私人專案讀不到，請確認它是公開的');
  if (r.status === 403 || r.status === 429) throw new GitHubProblem('GitHub 暫時限制讀取次數，請過一小時再試');
  if (retry && [502, 503, 504].includes(r.status)) { await new Promise(ok => setTimeout(ok, 1000)); return get(url, type, false); } // 偶發的伺服器錯誤只重試一次
  if (!r.ok) throw new GitHubProblem(`GitHub 回應錯誤（${r.status}）`);
  return r;
}

export function parseRepo(input) {
  const m = String(input || '').trim().match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]{1,39})\/([\w.-]{1,100}?)(?:\.git)?(?:\/tree\/([\w./-]{1,200}))?\/?(?:[?#].*)?$/i);
  if (!m || /^\.+$/.test(m[2]) || m[3]?.includes('..')) throw new GitHubProblem('請貼上 GitHub 專案網址，例如 https://github.com/名字/專案');
  return { owner: m[1], repo: m[2], branch: m[3]?.replace(/\/$/, '') || '' };
}

export async function listRepo(input) {
  const { owner, repo, branch } = parseRepo(input), base = `${API}/repos/${owner}/${repo}`;
  const sha = (await (await get(`${base}/commits/${encodeURIComponent(branch || 'HEAD')}`, 'application/vnd.github+json')).json()).sha;
  if (!/^[0-9a-f]{40}$/.test(sha || '')) throw new GitHubProblem('讀不到這個專案的版本');
  const tree = await (await get(`${base}/git/trees/${sha}?recursive=1`, 'application/vnd.github+json')).json();
  const files = (tree.tree || []).filter(f => f.type === 'blob' && f.mode !== '120000' && !BINARY.test(f.path) && f.size > 0 && f.size < 400_000)
    .map(f => ({ name: f.path, size: f.size, pick: !NOISE.test(f.path) && !/\.(md|txt)$/i.test(f.path) }));
  // 預設勾選太多時先放掉測試檔，免得一打開就超過上限
  if (files.reduce((n, f) => n + (f.pick ? f.size : 0), 0) > 800_000) files.forEach(f => { if (/(^|\/)(tests?|__tests__)\/|\.(test|spec)\.\w+$/i.test(f.name)) f.pick = false; });
  return { owner, repo, branch, sha, files: files.slice(0, 500), more: Math.max(0, files.length - 500) || (tree.truncated ? 1 : 0) };
}

export async function readRepo({ owner, repo, sha, names }) {
  if (!/^[\w-]{1,39}$/.test(owner || '') || !/^[\w.-]{1,100}$/.test(repo || '') || /^\.+$/.test(repo) || !/^[0-9a-f]{40}$/.test(sha || '')) throw new GitHubProblem('專案資料不正確，請重新讀取');
  const want = (Array.isArray(names) ? names : []).filter(n => typeof n === 'string' && n && !n.startsWith('/') && !n.split('/').some(p => p === '..' || p === '.'));
  if (want.length > MAX_FILES) throw new GitHubProblem(`已勾選 ${want.length} 個檔案，最多 ${MAX_FILES} 個，請少勾幾個`);
  if (!want.length) throw new GitHubProblem('請至少勾選一個檔案');
  const files = [];
  for (let i = 0; i < want.length; i += 6) files.push(...await Promise.all(want.slice(i, i + 6).map(async name => {
    const b = Buffer.from(await (await get(`${RAW}/${owner}/${repo}/${sha}/${name.split('/').map(encodeURIComponent).join('/')}`, 'text/plain')).arrayBuffer());
    if (b.includes(0)) throw new GitHubProblem(`${name} 不是文字檔`);
    return { name, text: b.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') };
  })));
  return { files };
}
