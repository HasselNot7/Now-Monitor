import type { CurveAnchor, CurvePoint } from "../types";
import type { Rect } from "./geometry";

/** 画布绝对像素坐标系下的贝塞尔锚点（in/out 为相对锚点自身的像素偏移量） */
export interface AbsAnchor {
  x: number;
  y: number;
  in?: [number, number];
  out?: [number, number];
  mode: "smooth" | "corner";
}

export const DEFAULT_CURVE_ANCHORS: CurveAnchor[] = [
  { x: 0.04, y: 0.82, out: [0.14, -0.02], mode: "smooth" },
  { x: 0.36, y: 0.18, in: [-0.14, 0], out: [0.14, 0], mode: "smooth" },
  { x: 0.66, y: 0.82, in: [-0.14, 0], out: [0.14, 0], mode: "smooth" },
  { x: 0.96, y: 0.18, in: [-0.14, 0.02], mode: "smooth" },
];

const r4 = (n: number) => Math.round(n * 10000) / 10000;

function nonZero(v?: [number, number] | null): [number, number] | undefined {
  if (!v || !Number.isFinite(v[0]) || !Number.isFinite(v[1])) return undefined;
  return Math.hypot(v[0], v[1]) > 1e-4 ? [v[0], v[1]] : undefined;
}

/** 45° 增量角度吸附（按住 Shift 时使用，对齐 PS 钢笔体验） */
export function snapAngle45(ox: number, oy: number, px: number, py: number): [number, number] {
  const dist = Math.hypot(px - ox, py - oy);
  if (dist < 1e-3) return [px, py];
  const ang = Math.round(Math.atan2(py - oy, px - ox) / (Math.PI / 4)) * (Math.PI / 4);
  return [ox + Math.cos(ang) * dist, oy + Math.sin(ang) * dist];
}

/** 围绕中心点 (cx, cy) 旋转坐标（正值顺时针，与 CSS rotate(deg) 一致） */
export function rotatePoint(x: number, y: number, cx: number, cy: number, deg: number): [number, number] {
  if (!deg) return [x, y];
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad), s = Math.sin(rad);
  const dx = x - cx, dy = y - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

/** 将部件归一化 points 转为画布绝对像素坐标下的 AbsAnchor 数组（自动兼容旧版 [x,y]） */
export function toAbsAnchors(
  raw: CurvePoint[] | undefined,
  r: Rect,
  smooth: boolean,
  closed: boolean,
): AbsAnchor[] {
  const src: CurvePoint[] = Array.isArray(raw) && raw.length >= 2 ? raw : DEFAULT_CURVE_ANCHORS;
  let hasObj = false;
  const parsed: AbsAnchor[] = [];
  for (const p of src) {
    if (Array.isArray(p)) {
      if (p.length < 2) continue;
      const nx = Number(p[0]), ny = Number(p[1]);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
      parsed.push({ x: r.x + nx * r.w, y: r.y + ny * r.h, mode: smooth ? "smooth" : "corner" });
    } else if (p && typeof p === "object") {
      const nx = Number(p.x), ny = Number(p.y);
      if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
      hasObj = true;
      const inH = Array.isArray(p.in) ? nonZero([p.in[0] * r.w, p.in[1] * r.h]) : undefined;
      const outH = Array.isArray(p.out) ? nonZero([p.out[0] * r.w, p.out[1] * r.h]) : undefined;
      const mode: "smooth" | "corner" = p.mode === "corner"
        ? "corner"
        : p.mode === "smooth"
          ? "smooth"
          : (inH || outH) ? "smooth" : "corner";
      parsed.push({ x: r.x + nx * r.w, y: r.y + ny * r.h, in: inH, out: outH, mode });
    }
  }
  if (parsed.length < 2) {
    return toAbsAnchors(DEFAULT_CURVE_ANCHORS, r, smooth, closed);
  }
  if (!hasObj && smooth) {
    const n = parsed.length;
    const at = (i: number) => closed ? parsed[(i + n) % n] : parsed[Math.max(0, Math.min(n - 1, i))];
    return parsed.map((a, i) => {
      const p0 = at(i - 1), p2 = at(i + 1);
      const dx = (p2.x - p0.x) / 6;
      const dy = (p2.y - p0.y) / 6;
      return {
        x: a.x,
        y: a.y,
        in: (closed || i > 0) ? nonZero([-dx, -dy]) : undefined,
        out: (closed || i < n - 1) ? nonZero([dx, dy]) : undefined,
        mode: "smooth",
      };
    });
  }
  return parsed;
}

/** 构造与渲染器 curve.js 完全一致的 SVG path d 字符串 */
export function buildAbsSvgPath(anchors: AbsAnchor[], smooth: boolean, closed: boolean): string {
  const n = anchors.length;
  if (!n) return "";
  const f = (v: number) => v.toFixed(2);
  if (n === 1) return `M${f(anchors[0].x)},${f(anchors[0].y)}`;
  if (!smooth) {
    const segs = anchors.map((a, i) => `${i === 0 ? "M" : "L"}${f(a.x)},${f(a.y)}`);
    if (closed) segs.push("Z");
    return segs.join(" ");
  }
  const cmds = [`M${f(anchors[0].x)},${f(anchors[0].y)}`];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % n];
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
  if (closed) cmds.push("Z");
  return cmds.join(" ");
}

/** 三次贝塞尔曲线在参数 t ∈ [0, 1] 处求值 */
export function evalCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const uu = u * u, tt = t * t;
  const uuu = uu * u, ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

function segmentPoints(a: AbsAnchor, b: AbsAnchor, smooth: boolean): [
  [number, number], [number, number], [number, number], [number, number],
] {
  const p0: [number, number] = [a.x, a.y];
  const p3: [number, number] = [b.x, b.y];
  if (!smooth) return [p0, p0, p3, p3];
  const p1: [number, number] = a.out ? [a.x + a.out[0], a.y + a.out[1]] : p0;
  const p2: [number, number] = b.in ? [b.x + b.in[0], b.y + b.in[1]] : p3;
  return [p0, p1, p2, p3];
}

/** 计算曲线真实包围盒并归一化打包回部件 { x, y, w, h, points }（pad=0，1:1 零偏移） */
export function packAnchorsToWidget(
  anchors: AbsAnchor[],
  canvasW: number,
  canvasH: number,
  smooth: boolean,
  closed: boolean,
): { x: number; y: number; w: number; h: number; points: CurveAnchor[] } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const include = (px: number, py: number) => {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };
  const n = anchors.length;
  for (const a of anchors) include(a.x, a.y);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const [p0, p1, p2, p3] = segmentPoints(anchors[i], anchors[(i + 1) % n], smooth);
    for (let s = 1; s < 24; s++) {
      const [qx, qy] = evalCubic(p0, p1, p2, p3, s / 24);
      include(qx, qy);
    }
  }
  const margin = 6;
  let x = Math.round(minX - margin);
  let y = Math.round(minY - margin);
  let w = Math.max(24, Math.round(maxX - minX + margin * 2));
  let h = Math.max(24, Math.round(maxY - minY + margin * 2));

  // 尽量保持在画布内（不截断曲线本身）
  if (x < 0) { w += x; x = 0; }
  if (y < 0) { h += y; y = 0; }
  if (x + w > canvasW) w = Math.max(24, canvasW - x);
  if (y + h > canvasH) h = Math.max(24, canvasH - y);
  w = Math.max(24, w);
  h = Math.max(24, h);

  const points: CurveAnchor[] = anchors.map(a => {
    const item: CurveAnchor = {
      x: r4((a.x - x) / w),
      y: r4((a.y - y) / h),
      mode: a.mode,
    };
    const inH = nonZero(a.in);
    const outH = nonZero(a.out);
    if (inH) item.in = [r4(inH[0] / w), r4(inH[1] / h)];
    if (outH) item.out = [r4(outH[0] / w), r4(outH[1] / h)];
    return item;
  });
  return { x, y, w, h, points };
}

/** 在曲线路径上查找离 (px, py) 最近的段与精确参数 t */
export function nearestPointOnCurve(
  anchors: AbsAnchor[],
  smooth: boolean,
  closed: boolean,
  px: number,
  py: number,
): { seg: number; t: number; x: number; y: number; dist: number } | null {
  const n = anchors.length;
  if (n < 2) return null;
  const segs = closed ? n : n - 1;
  let best = { seg: 0, t: 0.5, x: 0, y: 0, dist: Infinity };
  const STEPS = 32;
  for (let i = 0; i < segs; i++) {
    const [p0, p1, p2, p3] = segmentPoints(anchors[i], anchors[(i + 1) % n], smooth);
    let bestT = 0.5, bestD = Infinity;
    for (let s = 1; s < STEPS; s++) {
      const t = s / STEPS;
      const [qx, qy] = evalCubic(p0, p1, p2, p3, t);
      const d = Math.hypot(qx - px, qy - py);
      if (d < bestD) { bestD = d; bestT = t; }
    }
    // 局部二分细化 t
    let step = 1 / STEPS;
    for (let k = 0; k < 5; k++) {
      step *= 0.5;
      for (const cand of [bestT - step, bestT + step]) {
        if (cand <= 0.02 || cand >= 0.98) continue;
        const [qx, qy] = evalCubic(p0, p1, p2, p3, cand);
        const d = Math.hypot(qx - px, qy - py);
        if (d < bestD) { bestD = d; bestT = cand; }
      }
    }
    if (bestD < best.dist) {
      const [qx, qy] = evalCubic(p0, p1, p2, p3, bestT);
      best = { seg: i, t: bestT, x: qx, y: qy, dist: bestD };
    }
  }
  return Number.isFinite(best.dist) ? best : null;
}

/** De Casteljau 三次贝塞尔细分：在段 seg 的参数 t 处精准插点，完全不改变原曲线形态 */
export function splitCurveAt(
  anchors: AbsAnchor[],
  seg: number,
  t: number,
  smooth: boolean,
  closed: boolean,
): { anchors: AbsAnchor[]; insertedIndex: number } {
  const n = anchors.length;
  const next: AbsAnchor[] = anchors.map(a => ({
    x: a.x, y: a.y,
    in: a.in ? ([a.in[0], a.in[1]] as [number, number]) : undefined,
    out: a.out ? ([a.out[0], a.out[1]] as [number, number]) : undefined,
    mode: a.mode,
  }));
  const a = next[seg];
  const bIdx = (seg + 1) % n;
  const b = next[bIdx];
  const lerp = (u: [number, number], v: [number, number]): [number, number] => [
    u[0] + (v[0] - u[0]) * t,
    u[1] + (v[1] - u[1]) * t,
  ];
  if (!smooth || (!a.out && !b.in)) {
    const m = lerp([a.x, a.y], [b.x, b.y]);
    const inserted: AbsAnchor = { x: m[0], y: m[1], mode: "corner" };
    next.splice(seg + 1, 0, inserted);
    return { anchors: next, insertedIndex: seg + 1 };
  }
  const p0: [number, number] = [a.x, a.y];
  const p1: [number, number] = a.out ? [a.x + a.out[0], a.y + a.out[1]] : p0;
  const p2: [number, number] = b.in ? [b.x + b.in[0], b.y + b.in[1]] : [b.x, b.y];
  const p3: [number, number] = [b.x, b.y];

  const q0 = lerp(p0, p1);
  const q1 = lerp(p1, p2);
  const q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1);
  const r1 = lerp(q1, q2);
  const mid = lerp(r0, r1);

  a.out = nonZero([q0[0] - a.x, q0[1] - a.y]);
  b.in = nonZero([q2[0] - b.x, q2[1] - b.y]);
  const inserted: AbsAnchor = {
    x: mid[0],
    y: mid[1],
    in: nonZero([r0[0] - mid[0], r0[1] - mid[1]]),
    out: nonZero([r1[0] - mid[0], r1[1] - mid[1]]),
    mode: "smooth",
  };
  next.splice(seg + 1, 0, inserted);
  return { anchors: next, insertedIndex: seg + 1 };
}

/** 尖角 ↔ 平滑转换（对齐 PS 转换点工具）：平滑时按相邻点自动生成对称切线手柄 */
export function toggleAnchorMode(
  anchors: AbsAnchor[],
  idx: number,
  closed: boolean,
): AbsAnchor[] {
  const n = anchors.length;
  const cur = anchors[idx];
  if (!cur) return anchors;
  const hasHandles = !!(cur.in || cur.out);
  const next: AbsAnchor[] = anchors.map(a => ({
    ...a,
    in: a.in ? ([a.in[0], a.in[1]] as [number, number]) : undefined,
    out: a.out ? ([a.out[0], a.out[1]] as [number, number]) : undefined,
  }));
  if (cur.mode === "smooth" && hasHandles) {
    next[idx] = { x: cur.x, y: cur.y, mode: "corner" };
    return next;
  }
  const prev = closed ? next[(idx - 1 + n) % n] : next[Math.max(0, idx - 1)];
  const succ = closed ? next[(idx + 1) % n] : next[Math.min(n - 1, idx + 1)];
  let vx = succ.x - prev.x;
  let vy = succ.y - prev.y;
  const vlen = Math.hypot(vx, vy);
  if (vlen < 1e-3) { vx = 40; vy = 0; }
  else { vx /= vlen; vy /= vlen; }
  const dPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
  const dSucc = Math.hypot(succ.x - cur.x, succ.y - cur.y);
  const lenIn = Math.max(12, Math.min(80, (dPrev || dSucc || 48) * 0.28));
  const lenOut = Math.max(12, Math.min(80, (dSucc || dPrev || 48) * 0.28));
  next[idx] = {
    x: cur.x,
    y: cur.y,
    in: (closed || idx > 0) ? [-vx * lenIn, -vy * lenIn] : undefined,
    out: (closed || idx < n - 1) ? [vx * lenOut, vy * lenOut] : undefined,
    mode: "smooth",
  };
  return next;
}

/** 拖动一侧切线手柄时更新同锚点对侧手柄（smooth 保持共线；Alt 折断为尖角） */
export function updateHandle(
  anchor: AbsAnchor,
  side: "in" | "out",
  dx: number,
  dy: number,
  breakSymmetry: boolean,
  mirrorLength: boolean,
): AbsAnchor {
  const other: "in" | "out" = side === "in" ? "out" : "in";
  const next: AbsAnchor = {
    ...anchor,
    [side]: nonZero([dx, dy]),
  };
  if (breakSymmetry) {
    next.mode = "corner";
    return next;
  }
  if (anchor.mode === "smooth") {
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) {
      if (mirrorLength) next[other] = undefined;
    } else if (mirrorLength || !anchor[other]) {
      next[other] = [-dx, -dy];
    } else {
      const oLen = Math.hypot(anchor[other]![0], anchor[other]![1]);
      next[other] = [(-dx / len) * oLen, (-dy / len) * oLen];
    }
  }
  return next;
}
