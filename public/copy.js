const timers = new WeakMap();
const texts = new WeakMap();

async function copyText(btn, label) {
  clearTimeout(timers.get(btn));
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
    await navigator.clipboard.writeText(texts.get(btn)?.() ?? '');
    btn.textContent = '已複製';
  } catch {
    btn.textContent = '複製失敗';
  }
  timers.set(btn, setTimeout(() => { btn.textContent = label; }, 2000));
}

function makeButton(className, label, ariaLabel, getText) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;
  btn.textContent = label;
  if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
  texts.set(btn, getText);
  btn.addEventListener('click', () => copyText(btn, label));
  return btn;
}

export function addCopy(acts, body, m) {
  if (acts) {
    const getText = () => String(m?.text ?? '');
    const existing = acts.querySelector('.copy-btn');
    if (existing) texts.set(existing, getText);
    else acts.append(makeButton('copy-btn', '複製', '複製整則訊息', getText));
  }
  if (!body) return;
  for (const pre of body.querySelectorAll('pre')) {
    let wrap = pre.parentElement;
    if (!wrap || !wrap.classList.contains('codewrap')) {
      wrap = document.createElement('div');
      wrap.className = 'codewrap';
      pre.before(wrap);
      wrap.append(pre);
    }
    if (!wrap.querySelector('.code-copy')) {
      wrap.append(makeButton('code-copy', '複製', '複製程式碼', () => (pre.querySelector('code') || pre).textContent || ''));
    }
  }
}
