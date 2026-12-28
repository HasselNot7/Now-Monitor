import { el, state, dig, txt, meta, isHigh } from '../core.js';
import { splitUnit } from '../typography.js';
import { makeSpark } from './spark.js';

export function makeTrend(w) {
  const W = w.w ?? 260, H = w.h ?? 118;
  const label = el('span', 'trend-label');
  const value = el('strong');
  const heading = el('div', 'trend-heading', [label, value]);
  const host = el('div', 'free-trend', [heading]);
  host.style.width = W + 'px';
  host.style.minHeight = H + 'px';
  value.style.fontSize = (w.size ?? 25) + 'px';
  const st = w.style || {};
  const spark = makeSpark({
    metric: w.metric,
    samples: w.samples,
    min: w.min ?? 0,
    ceiling: w.ceiling ?? 0,
    w: W,
    h: Math.max(12, H - 42),
    style: {
      smooth: st.smooth,
      auto_scale: st.auto_scale,
      fill: st.fill,
      gradient: st.gradient,
      grid: st.grid,
      line_width: st.line_width,
      show_peak: st.show_peak,
    },
    typography: w.typography,
  });
  spark.host.style.width = '100%';
  spark.host.style.height = '';
  host.appendChild(spark.host);
  document.body.appendChild(host);
  return {
    host,
    update() {
      const mt = meta(w), v = dig(state.HW, w.metric);
      label.textContent = w.label || mt.name;
      const formatted = txt(v, mt);
      if (v == null || w.typography) {
        value.textContent = formatted;
      } else {
        const [num, unit] = splitUnit(formatted);
        value.replaceChildren(...(unit
          ? [document.createTextNode(num), el('span', 'tv-unit', [document.createTextNode(unit)])]
          : [document.createTextNode(formatted)]));
      }
      value.classList.toggle('tmiss', v == null);
      value.classList.toggle('high', isHigh(v, mt.warn));
      spark.update();
    },
    afterTypeset() {
      spark.afterTypeset?.();
    },
  };
}
