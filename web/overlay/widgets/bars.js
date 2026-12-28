// --- bars：柱状条原子件（自由画布，平滑水平滚动 + 自定义量程、圆角与渐变） ---
import { cssVar, el, isHigh, meta, sample, tail } from '../core.js';
import { curveBounds, makeScroller } from '../curve.js';
import { canvasGradient, gradientStops } from '../spectrum.js';

export function makeBars(w) {
  const W = Math.max(40, w.w ?? 120);
  const H = Math.max(12, w.h ?? 32);
  const samples = Math.max(10, Math.min(300, w.samples ?? 30));
  const minVal = w.min ?? 0;
  const maxVal = w.ceiling ?? 0;
  const st = w.style || {};
  const autoScale = !!st.auto_scale;
  const maxRad = Math.max(0, Math.min(20, st.radius ?? 2));
  const useGrad = st.gradient === true;

  const host = el('div', 'free-bars');
  host.style.width = W + 'px';
  host.style.height = H + 'px';
  const cv = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.width = '100%';
  cv.style.height = '100%';
  host.appendChild(cv);
  document.body.appendChild(host);
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);

  const scroller = makeScroller('bars:' + w.metric, host);

  return {
    host,
    update() {
      const mt = meta({ metric: w.metric });
      const buf = tail(sample(w.metric, samples + 1), samples + 1);
      const [lo, targetHi] = curveBounds(buf.slice(-samples), mt, autoScale, minVal, maxVal);
      scroller.render([targetHi], (p, peaks) =>
        drawSparkBars(cv, host, w, W, H, buf, samples, p, lo, peaks[0], mt, maxRad, useGrad));
    },
  };
}

function drawSparkBars(cv, host, w, W, H, buf, samples, p, lo, hi, metric, maxRad, useGrad) {
  const ctx = cv.getContext('2d');
  const cFill = cssVar(cv, '--bar-fill', '#98c379');
  const cHigh = cssVar(cv, '--bar-high', '#e06c75');
  ctx.clearRect(0, 0, W, H);
  const len = buf.length;
  if (!len) return;

  const grad = useGrad ? canvasGradient(ctx, 0, H, 0, 0, gradientStops(host, w)) : null;

  const span = Math.max(1e-6, (hi || 1) - lo);
  const slot = W / samples;
  const gap = slot >= 3 ? 1 : (slot >= 1.8 ? 0.5 : 0);
  const barW = Math.max(1, slot - gap);
  const offset = len > 1 ? (1 - p) * slot : 0;

  for (let i = 0; i < len; i++) {
    const v = buf[i];
    if (v == null || !Number.isFinite(v)) continue;
    const x = W - (len - i) * slot + offset;
    if (x + barW < 0 || x > W) continue;
    const ratio = Math.max(0, Math.min(1, (v - lo) / span));
    const h = Math.max(2, ratio * (H - 1));
    ctx.fillStyle = grad || (isHigh(v, metric?.warn) ? cHigh : cFill);
    const rad = Math.min(maxRad, barW / 2, h / 2);
    if (rad > 0.3 && ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(x, H - h, barW, h, [rad, rad, 0, 0]);
      ctx.fill();
    } else {
      ctx.fillRect(x, H - h, barW, h);
    }
  }
}
