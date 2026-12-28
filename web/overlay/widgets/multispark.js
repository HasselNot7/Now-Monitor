// --- multispark：多指标对比曲线 / 上下双向镜像波形 ----------------------------
// 支持 overlay（叠层对比，如 CPU vs GPU）与 mirror（上下镜像，如上行 ↑ / 下行 ↓）。
// 每条序列支持独立自定义颜色（item.color）与独立 Y 轴量程（item.min / item.ceiling，留空沿用组件级）。
import { asRef, cssVar, el, meta, sample, tail, txt } from '../core.js';
import { curveBounds, drawScrollCurve, makeScroller } from '../curve.js';

const FALLBACK_COLORS = ['#98c379', '#61afef', '#e5c07b', '#e06c75', '#c678dd', '#d19a66'];

function hexHue(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx === mn) return null;
  const d = mx - mn;
  let h;
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return h * 60;
}

function seriesColors(host, items) {
  const c0 = cssVar(host, '--bar-fill', '#98c379');
  const c1 = cssVar(host, '--prompt-symbol', '#61afef');
  const c2 = cssVar(host, '--label-color', '#e5c07b');
  const seed = hexHue(c0);
  return items.map((item, i) => {
    if (typeof item.color === 'string' && item.color.trim()) return item.color.trim();
    if (i === 0) return c0;
    if (i === 1) return c1;
    if (i === 2) return c2;
    return seed == null ? FALLBACK_COLORS[i % FALLBACK_COLORS.length]
      : `hsl(${((seed + i * 137.5) % 360).toFixed(1)} 45% 64%)`;
  });
}

export function makeMultispark(w) {
  const W = Math.max(60, w.w ?? 260);
  const H = Math.max(20, w.h ?? 56);
  const samples = Math.max(10, Math.min(300, w.samples ?? 45));
  const mode = w.mode ?? 'overlay';
  const wMin = w.min ?? 0;
  const wMax = w.ceiling ?? 0;
  const st = w.style || {};
  const fill = st.fill !== false;
  const gradient = st.gradient !== false;
  const smooth = st.smooth !== false;
  const autoScale = st.auto_scale === true;
  const showGrid = st.grid !== false;
  const showLegend = st.legend !== false;
  const lineWidth = Math.max(1, Math.min(6, st.line_width ?? 2));

  const items = ((w.metrics || {}).metrics || []).map(asRef).filter(o => o && o.metric);
  const host = el('div', 'free-multispark');
  host.style.width = W + 'px';
  host.style.minHeight = H + 'px';

  const legendNodes = [];
  if (showLegend && items.length) {
    const legendBar = el('div', 'ms-legend');
    items.forEach(o => {
      const mt = meta(o);
      const dot = el('span', 'ms-dot');
      const name = el('span', 'ms-name');
      name.textContent = o.label || mt.name || o.metric;
      const val = el('span', 'ms-val');
      val.textContent = '--';
      legendBar.appendChild(el('span', 'ms-item', [dot, name, val]));
      legendNodes.push({ dot, val });
    });
    host.appendChild(legendBar);
  }

  const cvWrap = el('div', 'ms-canvas-wrap');
  const cv = document.createElement('canvas');
  cvWrap.appendChild(cv);
  host.appendChild(cvWrap);
  document.body.appendChild(host);

  const pad = Number.isFinite(st.bg?.padding) ? Math.max(0, st.bg.padding) : 0;
  const bdr = Number.isFinite(st.bg?.border) ? Math.max(0, st.bg.border) : 0;
  const inset = (pad + bdr) * 2;
  const legH = showLegend && items.length ? 20 : 0;
  let cw = Math.max(40, W - inset);
  let ch = Math.max(14, H - inset - legH);
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(cw * dpr);
  cv.height = Math.round(ch * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const scroller = makeScroller(`ms:${mode}:${items.map(o => o.metric).join(',')}`, host);
  let colored = false;
  let colors = [];
  let lastDraw = null;

  function syncSize() {
    const nw = Math.max(20, Math.round(cvWrap.clientWidth));
    const nh = Math.max(12, Math.round(cvWrap.clientHeight));
    if (!nw || !nh || (nw === cw && nh === ch)) return false;
    cw = nw;
    ch = nh;
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return true;
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      if (syncSize() && lastDraw) {
        drawAll(lastDraw.bufs, lastDraw.p, lastDraw.lows, lastDraw.highs);
      }
    }).observe(cvWrap);
  }

  function drawAll(bufs, p, lows, highs) {
    lastDraw = { bufs, p, lows, highs };
    syncSize();
    if (!colored) {
      colored = true;
      colors = seriesColors(host, items);
      legendNodes.forEach((n, i) => { n.dot.style.background = colors[i]; });
    }
    ctx.clearRect(0, 0, cw, ch);

    if (showGrid) {
      ctx.save();
      ctx.strokeStyle = cssVar(host, '--dim-color', '#4c566a');
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      if (mode === 'mirror') {
        const mid = Math.round(ch / 2) + 0.5;
        ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(cw, mid); ctx.stroke();
      } else {
        for (const f of [0.25, 0.5, 0.75]) {
          const y = Math.round(ch * f) + 0.5;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (mode === 'mirror') {
      const mid = ch / 2;
      const drawHalf = (idx, dir) => {
        const buf = bufs[idx];
        if (!buf || !buf.length) return;
        const lo = lows[idx] ?? 0;
        const span = Math.max(1e-6, (highs[idx] ?? 1) - lo);
        const py = v => mid + dir * (Math.max(0, Math.min(1, (v - lo) / span))) * (mid - 4);
        drawScrollCurve(ctx, {
          buf, samples, p, left: 3, right: cw - 3, top: 0, bottom: ch,
          baseY: mid, py, color: colors[idx], fill, gradient, fillAlpha: 0.28,
          lineWidth, smooth, tipRadius: Math.max(2, lineWidth * 1.25),
        });
      };
      if (items[0]) drawHalf(0, -1);
      if (items[1]) drawHalf(1, 1);
      return;
    }

    items.forEach((_, idx) => {
      const buf = bufs[idx];
      if (!buf || !buf.length) return;
      const lo = lows[idx] ?? 0;
      const span = Math.max(1e-6, (highs[idx] ?? 1) - lo);
      const py = v => ch - 4 - (Math.max(0, Math.min(1, (v - lo) / span))) * (ch - 8);
      drawScrollCurve(ctx, {
        buf, samples, p, left: 3, right: cw - 3, top: 0, bottom: ch,
        baseY: ch, py, color: colors[idx], fill, gradient, fillAlpha: 0.28,
        lineWidth, smooth, tipRadius: Math.max(2, lineWidth * 1.25),
      });
    });
  }

  return {
    host,
    update() {
      const metas = items.map(meta);
      const bufs = items.map((o, idx) => {
        const buf = tail(sample(o.metric, samples + 1), samples + 1);
        if (legendNodes[idx]) {
          const last = buf.length ? buf[buf.length - 1] : null;
          legendNodes[idx].val.textContent = txt(last, metas[idx]);
          legendNodes[idx].val.classList.toggle('tmiss', last == null);
        }
        return buf;
      });

      const hasPerSeriesRange = items.some(o => Number.isFinite(o.min) || (Number.isFinite(o.ceiling) && o.ceiling > 0));
      let lows, targetHighs;
      if (mode === 'overlay' && !hasPerSeriesRange && metas.length > 1
          && metas.every(m => m.unit && m.unit === metas[0].unit)) {
        const [lo, hi] = curveBounds(bufs.flatMap(b => b.slice(-samples)), metas[0], autoScale, wMin, wMax);
        lows = bufs.map(() => lo);
        targetHighs = bufs.map(() => hi);
      } else {
        const bounds = bufs.map((b, i) => curveBounds(
          b.slice(-samples),
          metas[i],
          autoScale,
          Number.isFinite(items[i].min) ? items[i].min : wMin,
          Number.isFinite(items[i].ceiling) && items[i].ceiling > 0 ? items[i].ceiling : wMax,
        ));
        lows = bounds.map(b => b[0]);
        targetHighs = bounds.map(b => b[1]);
      }
      scroller.render(targetHighs, (p, peaks) => drawAll(bufs, p, lows, peaks));
    },
    afterTypeset() {
      if (syncSize() && lastDraw) {
        drawAll(lastDraw.bufs, lastDraw.p, lastDraw.lows, lastDraw.highs);
      }
    },
  };
}
