import { el, dig, meta, isHigh, percent, state } from '../core.js';
import { gradientStops, sampleRamp, scaleFor } from '../spectrum.js';

export function makeSegments(w) {
  const count = Math.min(64, Math.max(3, w.count ?? 20));
  const st = w.style || {};
  const rad = Math.max(0, Math.min(50, st.radius ?? 4));
  const useGrad = st.gradient === true;
  const bars = Array.from({ length: count }, () => {
    const b = el('i');
    b.style.borderRadius = rad + 'px';
    return b;
  });
  const host = el('div', 'free-segments', bars);
  host.style.width = (w.w ?? 240) + 'px';
  host.style.height = (w.h ?? 18) + 'px';
  host.style.gap = `min(${w.gap ?? 3}px, ${50 / count}%)`;
  document.body.appendChild(host);
  return {
    host,
    update() {
      const v = dig(state.HW, w.metric);
      const mt = meta(w);
      const range = scaleFor(w, mt, Number.isFinite(v) ? [v] : []);
      const lit = Math.round(percent(v, range) * count / 100);
      host.classList.toggle('high', !useGrad && isHigh(v, mt.warn));
      host.classList.toggle('tmiss', v == null);
      const ramp = useGrad ? gradientStops(host, w) : null;
      bars.forEach((bar, i) => {
        const on = i < lit;
        bar.classList.toggle('lit', on);
        if (ramp && on) {
          const pos = count > 1 ? i / (count - 1) : 0;
          bar.style.background = sampleRamp(ramp, pos);
        } else {
          bar.style.background = '';
        }
      });
    },
  };
}
