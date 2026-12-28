// --- timer：LIVE 直播计时器 / BRB 倒计时（零传感器依赖） ----------------------
// mode: uptime（自页面载入起正计时）/ countdown（倒计时，归零变告警红）。
// 与 clock（当前系统时钟）明确分工。
import { el } from '../core.js';

const pad2 = n => String(Math.max(0, Math.floor(n))).padStart(2, '0');
const BOOT_MS = Date.now();

function fmtSpan(sec, showSec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return showSec ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}`;
  return showSec ? `${pad2(m)}:${pad2(s)}` : `${pad2(m)}m`;
}

export function makeTimer(w) {
  const mode = w.mode ?? 'uptime';
  const prefix = w.prefix ?? 'LIVE';
  const minutes = Math.max(1, Math.min(360, w.minutes ?? 5));
  const size = Math.max(10, Math.min(72, w.size ?? 20));
  const showSec = (w.show_seconds ?? true) !== false;
  const showDot = !(w.style && w.style.dot === false);

  const host = el('div', `free-timer mode-${mode}`);
  host.style.fontSize = size + 'px';

  if (showDot) {
    const dot = el('span', 'tm-dot');
    const ds = Math.max(6, Math.round(size * 0.4));
    dot.style.width = ds + 'px';
    dot.style.height = ds + 'px';
    host.appendChild(dot);
  }
  if (prefix) {
    const tag = el('span', 'tm-prefix');
    tag.style.fontSize = Math.max(10, Math.round(size * 0.65)) + 'px';
    tag.textContent = prefix;
    host.appendChild(tag);
  }
  const clockEl = el('span', 'tm-val');
  host.appendChild(clockEl);
  document.body.appendChild(host);

  const startMs = mode === 'uptime' ? BOOT_MS : Date.now();
  const totalSec = minutes * 60;

  return {
    host,
    update() {
      const elapsed = Math.floor((Date.now() - startMs) / 1000);
      if (mode === 'countdown') {
        const left = Math.max(0, totalSec - elapsed);
        clockEl.textContent = fmtSpan(left, showSec);
        host.classList.toggle('high', left === 0);
        return;
      }
      const h = Math.floor(elapsed / 3600);
      const m = Math.floor((elapsed % 3600) / 60);
      const s = elapsed % 60;
      clockEl.textContent = showSec
        ? `${pad2(h)}:${pad2(m)}:${pad2(s)}`
        : `${pad2(h)}:${pad2(m)}`;
      host.classList.remove('high');
    },
  };
}
