import { el, sample, tail, meta, percent } from '../core.js';
import { canvasGradient, gradientStops, sampleRamp, scaleFor, stops } from '../spectrum.js';

export function makeMatrix(w) {
  const host = el('canvas', 'terminal-matrix');
  const width = Math.min(4096, Math.max(1, w.w ?? 360));
  const height = Math.min(2048, Math.max(1, w.h ?? 96));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  host.width = Math.round(width * dpr);
  host.height = Math.round(height * dpr);
  host.style.width = width + 'px';
  host.style.height = height + 'px';
  const ctx = host.getContext('2d');
  ctx.scale(dpr, dpr);

  const n = w.samples ?? 60;
  const pitch = w.pitch ?? 5;
  const mode = w.mode ?? 'mirror';
  const shape = w.shape ?? 'dots';
  const mirror = mode === 'mirror';
  const isBraille = shape === 'braille';
  const stepX = isBraille ? Math.max(2.5, pitch * 0.68) : pitch;
  const stepY = isBraille ? Math.max(2.5, pitch * 0.68) : pitch;
  const depth = mirror ? height / 2 : height;
  const rows = Math.max(1, Math.floor(depth / stepY));
  const cols = Math.max(1, Math.floor(width / stepX));

  // Prefer complete rows near the ideal aspect ratio, even for prime sample counts.
  const ideal = Math.sqrt(n * width / height);
  let across = 1, best = Infinity;
  for (let c = 1; c <= n; c++) {
    const empty = Math.ceil(n / c) * c - n;
    const score = Math.abs(Math.log(c / ideal)) + 3 * empty / n;
    if (score < best) { best = score; across = c; }
  }
  document.body.appendChild(host);

  return {
    host,
    update() {
      ctx.clearRect(0, 0, width, height);
      const values = tail(sample(w.metric, n), n);
      if (!values.some(Number.isFinite)) {
        ctx.fillStyle = getComputedStyle(host).getPropertyValue('--dim-color');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '14px monospace';
        ctx.fillText('--', width / 2, height / 2);
        return;
      }
      const range = scaleFor(w, meta(w), values);
      const [low] = stops(host, w);
      const useGrad = w.style?.gradient !== false;
      const ramp = useGrad ? gradientStops(host, w) : null;
      const cellRad = Math.max(0, Math.min(16, w.style?.radius ?? 0));
      const fillBox = (bx, by, bw, bh) => {
        const r = Math.min(cellRad, bw / 2, bh / 2);
        if (r > 0.3 && ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, r);
          ctx.fill();
        } else {
          ctx.fillRect(bx, by, bw, bh);
        }
      };
      const cell = (x, y, dx, dy) => {
        if (isBraille) {
          // 锐利 btop 盲文微点（清晰留白，极细像素质感）
          const dotW = Math.max(1.2, Math.min(2.2, dx * 0.44));
          const dotH = Math.max(1.2, Math.min(2.2, dy * 0.44));
          ctx.fillRect(
            Math.round((x + (dx - dotW) * 0.5) * 2) / 2,
            Math.round((y + (dy - dotH) * 0.5) * 2) / 2,
            dotW,
            dotH,
          );
          return;
        }
        const gap = shape === 'dots' ? 0.51 : shape === 'blocks' ? 0.2 : 0;
        fillBox(
          Math.floor(x + dx * gap / 2), Math.floor(y + dy * gap / 2),
          Math.max(1, Math.round(dx * (1 - gap))), Math.max(1, Math.round(dy * (1 - gap))),
        );
      };
      const start = n - values.length;
      if (mode === 'heat') {
        const heatRows = Math.max(1, Math.ceil(n / across));
        const rawPitch = Math.min(width / across, height / heatRows);
        const gapRatio = shape === 'dots' ? 0.36 : shape === 'blocks' ? 0.18 : 0;
        const gapPx = gapRatio > 0 ? Math.max(2, Math.round(rawPitch * gapRatio)) : 0;
        const maxCellW = (width - gapPx * (across - 1)) / across;
        const maxCellH = (height - gapPx * (heatRows - 1)) / heatRows;
        const side = Math.max(2, Math.floor(Math.min(maxCellW, maxCellH)));
        const gridW = across * side + gapPx * (across - 1);
        const gridH = heatRows * side + gapPx * (heatRows - 1);
        const ox = Math.floor((width - gridW) / 2);
        const oy = Math.floor((height - gridH) / 2);
        const heatRad = w.style?.radius != null
          ? cellRad
          : (shape === 'dots' ? side / 2 : shape === 'blocks' ? Math.max(2, Math.min(4, Math.round(side * 0.2))) : 0);
        const drawTile = (bx, by) => {
          const r = Math.min(heatRad, side / 2);
          if (r > 0.3 && ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(bx, by, side, side, r);
            ctx.fill();
          } else {
            ctx.fillRect(bx, by, side, side);
          }
        };
        const trackColor = getComputedStyle(host).getPropertyValue('--bar-bg').trim() || '#2c313c';
        for (let idx = 0; idx < n; idx++) {
          const bx = ox + (idx % across) * (side + gapPx);
          const by = oy + Math.floor(idx / across) * (side + gapPx);
          const v = idx >= start ? values[idx - start] : NaN;
          if (!Number.isFinite(v)) {
            ctx.fillStyle = trackColor;
            ctx.globalAlpha = 0.35;
            drawTile(bx, by);
            continue;
          }
          const f = percent(v, range) / 100;
          ctx.fillStyle = ramp ? sampleRamp(ramp, f) : low;
          ctx.globalAlpha = .22 + .78 * f;
          drawTile(bx, by);
        }
        ctx.globalAlpha = 1;
        return;
      }

      ctx.fillStyle = ramp
        ? canvasGradient(ctx, 0, mode === 'fall' ? 0 : height, 0, mode === 'fall' ? height : 0, ramp, mirror)
        : low;
      const dx = width / cols, dy = depth / rows;

      // 在列数高于采样数时平滑插值（让 btop 盲文波形连续流淌无粗台阶），否则取列内峰值
      for (let x = 0; x < cols; x++) {
        let val = -Infinity;
        if (isBraille && cols > n && values.length > 1) {
          const pos = (x / Math.max(1, cols - 1)) * (n - 1) - start;
          if (pos >= 0 && pos <= values.length - 1) {
            const i0 = Math.floor(pos), i1 = Math.min(values.length - 1, i0 + 1);
            const v0 = values[i0], v1 = values[i1];
            if (Number.isFinite(v0) && Number.isFinite(v1)) {
              val = v0 + (v1 - v0) * (pos - i0);
            } else if (Number.isFinite(v0)) val = v0;
            else if (Number.isFinite(v1)) val = v1;
          }
        } else {
          const from = Math.floor(x * n / cols) - start;
          const to = Math.max(from + 1, Math.floor((x + 1) * n / cols) - start);
          for (let i = from; i < to; i++) {
            if (Number.isFinite(values[i])) val = Math.max(val, values[i]);
          }
        }
        if (!Number.isFinite(val)) continue;
        const pct = percent(val, range) / 100;
        const lit = Math.max(1, Math.round(rows * pct));
        if (shape === 'bars') {
          const h = lit * dy;
          fillBox(x * dx, mode === 'fall' ? 0 : depth - h, dx + .1, mirror ? 2 * h : h);
        } else {
          for (let r = 0; r < lit; r++) {
            if (mode !== 'fall') cell(x * dx, depth - (r + 1) * dy, dx, dy);
            if (mode !== 'rise') cell(x * dx, (mirror ? depth : 0) + r * dy, dx, dy);
          }
        }
      }
    },
  };
}
