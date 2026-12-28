// --- panel：纯背景面板（自由画布） --------------------------------------------
// 没有数据，就是一块可调底色/圆角/描边的矩形：垫在其他部件后面自己拼卡片。
// 层级用编辑器的图层控制把它压到最底。
import { el, withAlpha } from '../core.js';

export function makePanel(w) {
  const host = el('div', 'free-panel');
  const bg = (w.style && w.style.bg) || {};
  host.style.backgroundColor =
    typeof bg.color === 'string' && bg.color ? withAlpha(bg.color, bg.alpha) : withAlpha('#1b1d24', bg.alpha);
  host.style.borderRadius = Number.isFinite(bg.radius) ? Math.max(0, bg.radius)+'px' : 'var(--surface-radius,12px)';
  if (Number.isFinite(bg.border) && bg.border > 0) {
    host.style.border = bg.border + 'px solid ' +
      (typeof bg.border_color === 'string' && bg.border_color ? bg.border_color : 'rgba(255,255,255,0.10)');
  }
  if(w.finish && w.finish !== 'plain') {
    host.classList.add('finish-'+w.finish);
    if(!bg.color) host.style.backgroundColor = w.finish==='stripe' ? 'var(--bar-fill)' :
      'var(--surface-color, color-mix(in srgb, var(--text-color) 7%, var(--bg-color)))';
  }
  document.body.appendChild(host);
  return { host, update() {} };
}
