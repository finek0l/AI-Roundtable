const STORE_KEY = 'ai-roundtable-notify-v1';
const DEFAULT_NOTE = '分頁在背景且討論完成時提醒，不含討論內容';

const supported = () => typeof Notification === 'function';
const readEnabled = () => {
  try { return localStorage.getItem(STORE_KEY) === '1'; } catch { return false; }
};
const writeEnabled = on => {
  try { localStorage.setItem(STORE_KEY, on ? '1' : '0'); } catch { /* 略過 */ }
};
const askPermission = () => new Promise(resolve => {
  try {
    const p = Notification.requestPermission(resolve);
    if (p && typeof p.then === 'function') p.then(resolve, () => resolve('denied'));
  } catch {
    resolve('denied');
  }
});

let enabled = false;

function mount() {
  if (typeof document === 'undefined') return;
  const anchor = document.getElementById('auto')?.closest('label');
  if (!anchor || document.querySelector('label.check.notify')) return;

  const box = document.createElement('input');
  box.type = 'checkbox';
  const note = document.createElement('small');
  note.setAttribute('role', 'status');
  note.textContent = DEFAULT_NOTE;
  const span = document.createElement('span');
  span.append('完成時跳出桌面通知', note);
  const label = document.createElement('label');
  label.className = 'check notify';
  label.append(box, span);

  const saved = readEnabled();
  if (saved) {
    if (!supported()) {
      writeEnabled(false);
      note.textContent = '這個瀏覽器不支援桌面通知，已關閉';
    } else if (Notification.permission === 'granted') {
      enabled = true;
    } else if (Notification.permission === 'denied') {
      writeEnabled(false);
      note.textContent = '通知權限已被封鎖，請在瀏覽器網站設定中允許';
    } else {
      writeEnabled(false);
    }
  }
  box.checked = enabled;

  box.addEventListener('change', async () => {
    if (!box.checked) {
      enabled = false;
      writeEnabled(false);
      note.textContent = DEFAULT_NOTE;
      return;
    }
    if (!supported()) {
      enabled = false;
      box.checked = false;
      writeEnabled(false);
      note.textContent = '這個瀏覽器不支援桌面通知';
      return;
    }
    if (Notification.permission === 'granted') {
      enabled = true;
      writeEnabled(true);
      note.textContent = DEFAULT_NOTE;
      return;
    }
    if (Notification.permission === 'denied') {
      enabled = false;
      box.checked = false;
      writeEnabled(false);
      note.textContent = '通知權限已被封鎖，請在瀏覽器網站設定中允許';
      return;
    }
    box.disabled = true;
    const perm = await askPermission();
    box.disabled = false;
    if (perm === 'granted') {
      enabled = true;
      box.checked = true;
      writeEnabled(true);
      note.textContent = DEFAULT_NOTE;
    } else {
      enabled = false;
      box.checked = false;
      writeEnabled(false);
      note.textContent = perm === 'denied'
        ? '未取得通知權限，請在瀏覽器設定中允許後再試'
        : '沒有允許通知權限，已維持關閉';
    }
  });

  anchor.after(label);
}

export function notifyDone(count) {
  if (!enabled || !(count > 0) || typeof document === 'undefined' || !document.hidden) return;
  if (!supported() || Notification.permission !== 'granted') return;
  try {
    const n = new Notification('AI 圓桌', { body: `討論已完成，共 ${count} 次發言` });
    n.onclick = () => {
      try { if (typeof window !== 'undefined') window.focus?.(); } catch { /* 略過 */ }
      n.close();
    };
  } catch { /* 略過 */ }
}

mount();
