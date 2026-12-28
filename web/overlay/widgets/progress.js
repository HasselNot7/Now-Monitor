import { el, dig, meta, isHigh, percent, state } from '../core.js';
import { cssGradient, gradientStops, scaleFor } from '../spectrum.js';

// --- progress：单指标进度条，按指标量程定标（自由画布，可横可竖） -----------
// 支持自定义圆角 style.radius（0~50）与可选三色渐变 style.gradient + style.middle。
export function makeProgress(w) {
  const vertical = (w.orientation ?? 'h') === 'v';
  const host = el('div', 'free-progress');
  if (w.w) host.style.width = w.w + 'px';
  if (vertical) host.style.height = (w.h != null ? w.h : 40) + 'px';

  const st = w.style || {};
  const rad = Math.max(0, Math.min(50, st.radius ?? 4));
  const useGrad = st.gradient === true;

  const track = el('div', 'progress-track');
  track.style.borderRadius = rad + 'px';
  const fill = el('div', 'progress-fill');
  fill.style.borderRadius = rad + 'px';
  track.appendChild(fill);
  host.appendChild(track);

  if (vertical) {
    track.style.position = 'relative';
    track.style.width = '100%';
    track.style.height = '100%';
    fill.style.position = 'absolute';
    fill.style.left = '0';
    fill.style.bottom = '0';
    fill.style.width = '100%';
    if (useGrad) {
      fill.style.height = '100%';
      fill.style.transition = 'clip-path var(--anim-ms) ease';
    }
  } else {
    track.style.height = (w.height ?? 10) + 'px';
    if (useGrad) {
      fill.style.width = '100%';
      fill.style.transition = 'clip-path var(--anim-ms) ease';
    }
  }

  document.body.appendChild(host);
  return {
    host,
    update() {
      const v = state.HW ? dig(state.HW, w.metric) : null;
      const mt = meta({ metric: w.metric });
      const range = scaleFor(w, mt, Number.isFinite(v) ? [v] : []);
      const pct = percent(v, range);
      if (useGrad) {
        fill.style.background = cssGradient(vertical ? 'to top' : 'to right', gradientStops(host, w));
        fill.style.clipPath = vertical
          ? `inset(${100 - pct}% 0 0 0)`
          : `inset(0 ${100 - pct}% 0 0)`;
      } else {
        if (vertical) fill.style.height = pct + '%';
        else fill.style.width = pct + '%';
      }
      host.classList.toggle('high', !useGrad && isHigh(v, mt.warn));
    },
  };
}
