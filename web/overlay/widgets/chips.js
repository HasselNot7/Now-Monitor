// --- chips：现代指标胶囊行 ----------------------------------------------------
// 支持 pill（圆胶囊）/ soft（柔和芯片）/ plain（极简分隔）三种观感、微状态圆点、
// 自动换行（wrap=true）或单行自适应缩放（wrap=false + fit=shrink）。
// 复用 DOM 节点就地更新文本与状态类，确保 --anim-ms 过渡丝滑生效。
import { asRef, dig, el, isHigh, meta, state, txt } from '../core.js';

export function makeChips(w) {
  const specs = (w.items || []).map(asRef);
  const variant = w.variant ?? 'pill';
  const font = Math.max(9, Math.min(36, w.font ?? 13));
  const wrap = (w.wrap ?? true) !== false;
  const st = w.style || {};
  const showDot = st.dot !== false;
  const gap = Number.isFinite(st.gap) ? st.gap : (variant === 'plain' ? 14 : 8);

  const host = el('div', `chips v-${variant}` + (wrap ? ' wrap' : ''));
  host.style.fontSize = font + 'px';
  host.style.marginTop = (w.margin_top ?? 0) + 'px';
  host.style.gap = gap + 'px';
  host.dataset.fit = w.fit || 'none';

  const nodes = specs.map(s => {
    const chip = el('div', 'chip');
    if (Number.isFinite(st.radius)) chip.style.borderRadius = Math.max(0, Math.min(50, st.radius)) + 'px';
    const dot = showDot ? el('i', 'chip-dot') : null;
    const nameEl = el('b', 'chip-k');
    const valEl = el('span', 'chip-v');
    if (dot) chip.appendChild(dot);
    chip.appendChild(nameEl);
    chip.appendChild(valEl);
    host.appendChild(chip);
    return { spec: s, chip, nameEl, valEl };
  });

  const emptyEl = el('span', 'tmiss');
  emptyEl.textContent = '请选择指标';
  if (state.PREVIEW && !specs.length) host.appendChild(emptyEl);

  document.body.appendChild(host);

  return {
    host,
    update() {
      for (const n of nodes) {
        const mt = meta(n.spec);
        const v = state.HW ? dig(state.HW, n.spec.metric) : null;
        const hide = v == null && !state.PREVIEW;
        n.chip.style.display = hide ? 'none' : '';
        if (hide) continue;
        n.nameEl.textContent = mt.name;
        n.valEl.textContent = txt(v, mt);
        n.chip.classList.toggle('tmiss', v == null);
        n.chip.classList.toggle('warn', v != null && isHigh(v, mt.warn));
      }
      if (!wrap && host.dataset.fit === 'shrink') {
        host.style.fontSize = font + 'px';
        host.style.gap = gap + 'px';
        if (host.clientWidth && host.scrollWidth > host.clientWidth) {
          host.style.gap = Math.min(gap, 6) + 'px';
          const ratio = host.clientWidth / host.scrollWidth;
          host.style.fontSize = Math.max(9, Math.floor(font * Math.min(1, ratio))) + 'px';
        }
      }
    },
  };
}
