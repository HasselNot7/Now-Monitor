// --- spark：独立迷你曲线（canvas 面积图，平滑水平滚动 + 单调样条） -----------
// 支持自定义 Y 轴下限 min / 上限 ceiling（0 自动）、线宽 line_width、参考虚线 grid、
// 平滑曲线 smooth、面积填充 fill / gradient 与右上角峰值 show_peak。
import { canvasFont } from '../typography.js';
import { cssVar, el, isHigh, meta, sample, tail, txt } from '../core.js';
import { curveBounds, drawScrollCurve, makeScroller } from '../curve.js';

export function makeSpark(w) {
  const W = Math.max(40, w.w ?? 120);
  const H = Math.max(12, w.h ?? 32);
  const samples = Math.max(10, Math.min(300, w.samples ?? 30));
  const minVal = w.min ?? 0;
  const maxVal = w.ceiling ?? 0;
  const st = w.style || {};
  const fill = st.fill !== false;
  const gradient = st.gradient !== false;
  const smooth = st.smooth !== false;
  const autoScale = st.auto_scale === true;
  const showGrid = st.grid === true;
  const lineWidth = Math.max(1, Math.min(6, st.line_width ?? 2));
  const showPeak = !!st.show_peak;

  const host = el('div', 'free-spark');
  host.style.width = W + 'px';
  host.style.height = H + 'px';
  const wrap = el('div', 'spark-wrap');
  const cv = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  let cw = W, ch = H;
  cv.width = Math.round(cw * dpr);
  cv.height = Math.round(ch * dpr);
  wrap.appendChild(cv);
  host.appendChild(wrap);
  document.body.appendChild(host);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const scroller = makeScroller('spark:' + w.metric, host);
  let lastDraw = null;

  function syncSize() {
    const nw = Math.max(20, Math.round(wrap.clientWidth));
    const nh = Math.max(12, Math.round(wrap.clientHeight));
    if (!nw || !nh || (nw === cw && nh === ch)) return false;
    cw = nw; ch = nh;
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  function paint(buf, visible, p, lo, hi, mt) {
    lastDraw = { buf, visible, p, lo, hi, mt };
    syncSize();
    drawSparkArea(cv, cw, ch, buf, visible, samples, p, lo, hi, mt, fill, gradient, smooth, showGrid, lineWidth, showPeak ? mt : null, w.typography?.peak);
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (syncSize() && lastDraw) {
        paint(lastDraw.buf, lastDraw.visible, lastDraw.p, lastDraw.lo, lastDraw.hi, lastDraw.mt);
      }
    }).observe(wrap);
  }

  return {
    host,
    update() {
      const mt = meta({ metric: w.metric });
      const buf = tail(sample(w.metric, samples + 1), samples + 1);
      const visible = buf.slice(-samples);
      const [lo, targetHi] = curveBounds(visible, mt, autoScale, minVal, maxVal);
      scroller.render([targetHi], (p, peaks) =>
        paint(buf, visible, p, lo, peaks[0], mt));
    },
    afterTypeset() {
      if (syncSize() && lastDraw) {
        paint(lastDraw.buf, lastDraw.visible, lastDraw.p, lastDraw.lo, lastDraw.hi, lastDraw.mt);
      }
    },
  };
}

function drawSparkArea(cv, W, H, buf, visible, samples, p, lo, hi, mt, fill, gradient, smooth, showGrid, lineWidth, peakMt, fmt = {}) {
  const ctx = cv.getContext('2d');
  const cFill = cssVar(cv, '--bar-fill', '#98c379');
  const cHigh = cssVar(cv, '--bar-high', '#e06c75');
  ctx.clearRect(0, 0, W, H);
  if (!buf.length) return;

  if (showGrid) {
    ctx.save();
    ctx.strokeStyle = cssVar(cv, '--dim-color', '#4c566a');
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    for (const f of [0.25, 0.5, 0.75]) {
      const y = Math.round(H * f) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
  }

  const seen = visible.filter(Number.isFinite);
  const peakReal = seen.length ? Math.max(...seen) : null;
  let lastValid = null;
  for (let i = buf.length - 1; i >= 0; i--) {
    if (Number.isFinite(buf[i])) { lastValid = buf[i]; break; }
  }
  const col = isHigh(lastValid, mt.warn) ? cHigh : cFill;
  const peakPx = fmt.size || 10;
  const topPad = peakMt ? Math.min(peakPx + 4, Math.max(12, H * 0.55)) : 0;
  const span = Math.max(1e-6, (hi || 1) - lo);
  const py = v => H - 2 - Math.max(0, Math.min(1, (v - lo) / span)) * (H - 4 - topPad);

  drawScrollCurve(ctx, {
    buf, samples, p, left: 2, right: W - 2, top: 0, bottom: H,
    baseY: H, py, color: col, fill, gradient, fillAlpha: 0.30, lineWidth, smooth, tipRadius: 0,
  });

  if (peakMt && peakReal != null) {
    ctx.save();
    ctx.font = canvasFont(fmt, cssVar(cv, '--console-font', 'monospace'), 10, 400);
    ctx.letterSpacing = (fmt.spacing || 0) + 'px';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = fmt.color || cssVar(cv, '--label-color', '#e5c07b');
    ctx.fillText(txt(peakReal, peakMt), W - 2, 1, Math.max(10, W - 4));
    ctx.restore();
  }
}
