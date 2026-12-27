import { el, state, dig, txt, meta, isHigh } from '../core.js';
import { makeSpark } from './spark.js';

export function makeTrend(w) {
  const W = w.w ?? 260, H = w.h ?? 118;
  const label = el('span', 'trend-label');
  const value = el('strong');
  const heading = el('div', 'trend-heading', [label,value]);
  const host = el('div','free-trend',[heading]);
  host.style.width = W + 'px';
  host.style.height = H + 'px';
  value.style.fontSize = (w.size ?? 25) + 'px';
  const spark = makeSpark({metric:w.metric, samples:w.samples, w:W, h:Math.max(12,H-42)});
  spark.host.style.width = '100%';
  spark.host.style.height = '0';
  host.appendChild(spark.host);
  document.body.appendChild(host);
  return { host, update() {
    const mt = meta(w), v = dig(state.HW,w.metric);
    label.textContent = w.label || mt.name;
    value.textContent = txt(v,mt);
    value.classList.toggle('tmiss', v == null);
    value.classList.toggle('high',isHigh(v,mt.warn));
    spark.update();
  }};
}
