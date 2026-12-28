import { chartPeak } from './core.js';

export function scaleFor(w, mt, values) {
  const div = mt.divide || 1;
  const hasMin = Number.isFinite(w.min) && w.min !== 0;
  const hasMax = Number.isFinite(w.ceiling) && w.ceiling > 0;
  const lo = hasMin ? w.min * div : (mt.range ? mt.range[0] : 0);
  let hi;
  if (hasMax) hi = w.ceiling * div;
  else if (mt.range && mt.range[1] > lo) hi = mt.range[1];
  else hi = mt.unit === '%' ? 100 : chartPeak(values, mt);
  if (!(hi > lo)) hi = lo + 1;
  return [lo, hi];
}

export function stops(host, w) {
  const css = getComputedStyle(host);
  const color = key => css.getPropertyValue(key).trim();
  return [
    color('--bar-fill') || '#98c379',
    w.style?.middle || w.style?.secondary || color('--label-color') || '#e5c07b',
    color('--bar-high') || '#e06c75',
  ];
}

// 统一解析多节点色带 [[0~100, '#rrggbb'], ...]；未自定义时回退三色 [0, pivot, 100]。
export function gradientStops(host, w) {
  const custom = w.style?.stops;
  if (Array.isArray(custom) && custom.length >= 2) {
    const clean = custom
      .filter(s => Array.isArray(s) && s.length >= 2 && Number.isFinite(s[0]) && typeof s[1] === 'string' && s[1])
      .map(([p, c]) => [Math.max(0, Math.min(100, Number(p))), c])
      .sort((a, b) => a[0] - b[0]);
    if (clean.length >= 2) return clean;
  }
  const [low, mid, high] = stops(host, w);
  const pivot = Math.max(5, Math.min(95, w.pivot ?? 60));
  return [[0, low], [pivot, mid], [100, high]];
}

export function cssGradient(dir, ramp) {
  return `linear-gradient(${dir}, ${ramp.map(([p, c]) => `${c} ${p.toFixed(1)}%`).join(', ')})`;
}

export function canvasGradient(ctx, x0, y0, x1, y1, ramp, mirror = false) {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  if (mirror) {
    // 镜像波形：0.5 为基线（0% 色标），向 0 与 1 两端对称展开至 100% 色标
    for (const [p, c] of ramp) {
      const f = Math.max(0, Math.min(1, p / 100));
      grad.addColorStop(Math.max(0, 0.5 - f * 0.5), c);
      grad.addColorStop(Math.min(1, 0.5 + f * 0.5), c);
    }
  } else {
    for (const [p, c] of ramp) {
      grad.addColorStop(Math.max(0, Math.min(1, p / 100)), c);
    }
  }
  return grad;
}

function parseHex(c) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// 在任意多节点色带上按比例 t ∈ [0, 1] 采样插值颜色
export function sampleRamp(ramp, t) {
  const pct = Math.max(0, Math.min(100, t * 100));
  if (pct <= ramp[0][0]) return ramp[0][1];
  const last = ramp[ramp.length - 1];
  if (pct >= last[0]) return last[1];
  for (let i = 0; i < ramp.length - 1; i++) {
    const [p0, c0] = ramp[i], [p1, c1] = ramp[i + 1];
    if (pct >= p0 && pct <= p1) {
      const span = p1 - p0;
      const k = span > 0 ? (pct - p0) / span : 0;
      const a = parseHex(c0), b = parseHex(c1);
      if (a && b) {
        const r = Math.round(a[0] + (b[0] - a[0]) * k);
        const g = Math.round(a[1] + (b[1] - a[1]) * k);
        const bl = Math.round(a[2] + (b[2] - a[2]) * k);
        return `rgb(${r},${g},${bl})`;
      }
      return k < 0.5 ? c0 : c1;
    }
  }
  return last[1];
}
