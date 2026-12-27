import { el, dig, meta, isHigh, percent, state } from '../core.js';

export function makeSegments(w) {
  const count = Math.min(64, Math.max(3, w.count ?? 20));
  const bars = Array.from({length:count}, () => el('i'));
  const host = el('div', 'free-segments', bars);
  host.style.width = (w.w ?? 240) + 'px';
  host.style.height = (w.h ?? 18) + 'px';
  host.style.gap = `min(${w.gap ?? 3}px, ${50/count}%)`;
  document.body.appendChild(host);
  return { host, update() {
    const v = dig(state.HW,w.metric);
    const mt = meta(w);
    const lit = Math.round(percent(v, mt.range) * count / 100);
    host.classList.toggle('high', isHigh(v,mt.warn));
    host.classList.toggle('tmiss', v == null);
    bars.forEach((bar,i) => bar.classList.toggle('lit',i < lit));
  }};
}
