// --- curve：画布自由矢量贝塞尔曲线 / 折线 / 引导线（SVG，无传感器依赖） --------
// 支持两种锚点格式（自动兼容）：
//   1) 贝塞尔锚点：{ x, y, in?: [dx, dy], out?: [dx, dy], mode?: 'smooth' | 'corner' }
//   2) 旧版简写点：[nx, ny]（smooth=true 时自动用 Catmull-Rom 生成平滑切线）
// 坐标全部按 0~1 严格映射到部件 w×h 外框（pad=0，overflow=visible），与编辑器 1:1 零偏差。
import { el } from '../core.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_ANCHORS = [
  { x: 0.04, y: 0.82, out: [0.14, -0.02], mode: 'smooth' },
  { x: 0.36, y: 0.18, in: [-0.14, 0.0], out: [0.14, 0.0], mode: 'smooth' },
  { x: 0.66, y: 0.82, in: [-0.14, 0.0], out: [0.14, 0.0], mode: 'smooth' },
  { x: 0.96, y: 0.18, in: [-0.14, 0.02], mode: 'smooth' },
];

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  return node;
}

function readPair(v, W, H) {
  if (!Array.isArray(v) || v.length < 2) return null;
  const dx = Number(v[0]), dy = Number(v[1]);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return null;
  return [dx * W, dy * H];
}

// 解析归一化锚点到画布像素坐标（0..W, 0..H）
function parseAnchors(raw, W, H) {
  const src = Array.isArray(raw) && raw.length >= 2 ? raw : DEFAULT_ANCHORS;
  let hasObjects = false;
  const out = [];
  for (const p of src) {
    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0]), y = Number(p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      out.push({ x: x * W, y: y * H, in: null, out: null, legacy: true });
    } else if (p && typeof p === 'object') {
      const x = Number(p.x), y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      hasObjects = true;
      out.push({
        x: x * W,
        y: y * H,
        in: readPair(p.in, W, H),
        out: readPair(p.out, W, H),
        legacy: false,
      });
    }
  }
  if (out.length < 2) {
    return {
      hasObjects: true,
      anchors: DEFAULT_ANCHORS.map(a => ({
        x: a.x * W, y: a.y * H,
        in: readPair(a.in, W, H), out: readPair(a.out, W, H), legacy: false,
      })),
    };
  }
  return { hasObjects, anchors: out };
}

// 将旧版纯点数组通过 Catmull-Rom 转为等效贝塞尔句柄
function fillLegacyHandles(anchors, closed) {
  const n = anchors.length;
  const at = i => closed ? anchors[(i + n) % n] : anchors[Math.max(0, Math.min(n - 1, i))];
  return anchors.map((a, i) => {
    const p0 = at(i - 1), p1 = a, p2 = at(i + 1);
    const dx = (p2.x - p0.x) / 6;
    const dy = (p2.y - p0.y) / 6;
    return {
      x: p1.x,
      y: p1.y,
      in: (closed || i > 0) ? [-dx, -dy] : null,
      out: (closed || i < n - 1) ? [dx, dy] : null,
    };
  });
}

function buildPath(anchors, hasObjects, smooth, closed) {
  const n = anchors.length;
  const f = v => v.toFixed(2);
  if (!smooth) {
    const segs = anchors.map((a, i) => `${i === 0 ? 'M' : 'L'}${f(a.x)},${f(a.y)}`);
    if (closed) segs.push('Z');
    return { d: segs.join(' '), resolved: anchors.map(a => ({ x: a.x, y: a.y, in: null, out: null })) };
  }
  const resolved = hasObjects ? anchors : fillLegacyHandles(anchors, closed);
  const cmds = [`M${f(resolved[0].x)},${f(resolved[0].y)}`];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = resolved[i];
    const b = resolved[(i + 1) % n];
    if (!a.out && !b.in) {
      cmds.push(`L${f(b.x)},${f(b.y)}`);
    } else {
      const c1x = a.x + (a.out ? a.out[0] : 0);
      const c1y = a.y + (a.out ? a.out[1] : 0);
      const c2x = b.x + (b.in ? b.in[0] : 0);
      const c2y = b.y + (b.in ? b.in[1] : 0);
      cmds.push(`C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(b.x)},${f(b.y)}`);
    }
  }
  if (closed) cmds.push('Z');
  return { d: cmds.join(' '), resolved };
}

function endpointAngles(resolved) {
  const n = resolved.length;
  const a0 = resolved[0], a1 = resolved[1];
  let sdx = a0.x - a1.x, sdy = a0.y - a1.y;
  if (a0.out) { sdx = -a0.out[0]; sdy = -a0.out[1]; }
  else if (a1.in) { sdx = a0.x - (a1.x + a1.in[0]); sdy = a0.y - (a1.y + a1.in[1]); }

  const b1 = resolved[n - 1], b0 = resolved[n - 2];
  let edx = b1.x - b0.x, edy = b1.y - b0.y;
  if (b1.in) { edx = -b1.in[0]; edy = -b1.in[1]; }
  else if (b0.out) { edx = b1.x - (b0.x + b0.out[0]); edy = b1.y - (b0.y + b0.out[1]); }

  return [Math.atan2(sdy, sdx), Math.atan2(edy, edx)];
}

function makeMarker(kind, x, y, angle, thickness, color) {
  if (!kind || kind === 'none') return null;
  const sz = Math.max(6, thickness * 3.1);
  if (kind === 'dot') {
    return svgEl('circle', { cx: x.toFixed(2), cy: y.toFixed(2), r: (sz * 0.42).toFixed(2), fill: color });
  }
  const deg = (angle * 180 / Math.PI).toFixed(2);
  if (kind === 'diamond') {
    const h = sz * 0.55;
    return svgEl('polygon', {
      points: `${h},0 0,${h * 0.72} ${-h},0 0,${-h * 0.72}`,
      fill: color,
      transform: `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${deg})`,
    });
  }
  const len = sz * 1.15, wid = sz * 0.58;
  return svgEl('path', {
    d: `M${(-len).toFixed(2)},${(-wid).toFixed(2)} L0,0 L${(-len).toFixed(2)},${wid.toFixed(2)}`,
    fill: 'none',
    stroke: color,
    'stroke-width': Math.max(1.5, thickness),
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    transform: `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${deg})`,
  });
}

export function makeCurve(w) {
  const W = Math.max(20, w.w ?? 220);
  const H = Math.max(20, w.h ?? 90);
  const smooth = (w.smooth ?? true) !== false;
  const closed = !!(w.closed ?? false);
  const thickness = Math.max(1, Math.min(24, w.thickness ?? 2));
  const dash = w.dash ?? 'solid';
  const arrowStart = w.arrow_start ?? 'none';
  const arrowEnd = w.arrow_end ?? 'none';
  const st = w.style || {};
  const fillOn = st.fill === true;
  const fillAlpha = Math.max(0.05, Math.min(1, (st.fill_alpha ?? 16) / 100));

  const host = el('div', 'free-curve');
  host.style.width = W + 'px';
  host.style.height = H + 'px';

  const { hasObjects, anchors } = parseAnchors(w.points, W, H);
  const { d, resolved } = buildPath(anchors, hasObjects, smooth, closed);
  const color = 'var(--bar-fill)';

  const svg = svgEl('svg', {
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: 'none',
    overflow: 'visible',
  });

  if (fillOn) {
    svg.appendChild(svgEl('path', {
      d: closed ? d : d + ' Z',
      fill: color,
      'fill-opacity': fillAlpha.toFixed(2),
      stroke: 'none',
    }));
  }

  const dashArray = dash === 'dashed'
    ? `${(thickness * 3.5).toFixed(1)} ${(thickness * 2.4).toFixed(1)}`
    : dash === 'dotted'
      ? `0.1 ${(thickness * 2.3).toFixed(1)}`
      : undefined;

  svg.appendChild(svgEl('path', {
    d,
    fill: 'none',
    stroke: color,
    'stroke-width': thickness,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'stroke-dasharray': dashArray,
  }));

  if (!closed && resolved.length >= 2) {
    const [startAng, endAng] = endpointAngles(resolved);
    const first = resolved[0], last = resolved[resolved.length - 1];
    const mStart = makeMarker(arrowStart, first.x, first.y, startAng, thickness, color);
    const mEnd = makeMarker(arrowEnd, last.x, last.y, endAng, thickness, color);
    if (mStart) svg.appendChild(mStart);
    if (mEnd) svg.appendChild(mEnd);
  }

  host.appendChild(svg);
  document.body.appendChild(host);
  return { host, update() {} };
}
