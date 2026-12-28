import type React from "react";
import type { FreePos, NodeBase } from "../types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DragState {
  target: "widget" | "prompt";
  i: number;
  mode: "move" | "resize" | "rotate";
  sx: number; sy: number;
  ox: number; oy: number; ow: number; oh: number;
  stretch: boolean;
  nx?: number; ny?: number; nw?: number; nh?: number;
  targets?: number[];
  origins?: Record<number, { x: number; y: number }>;
  npos?: Record<number, { x: number; y: number }>;
  handle?: string;
  cx?: number; cy?: number;
  rot0?: number; ang0?: number; nrot?: number;
  gbox?: { x: number; y: number; w: number; h: number };
  gnx?: number; gny?: number; gnw?: number; gnh?: number;
  gmembers?: { i: number; x: number; y: number; w: number; h: number }[];
}

/** Figma 式八向缩放手柄：四角 + 四边，位置/光标一次性声明。 */
export const HANDLES: [string, string, React.CSSProperties][] = [
  ["nw", "nwse-resize", { left: -5, top: -5 }],
  ["n", "ns-resize", { left: "50%", top: -5, marginLeft: -5 }],
  ["ne", "nesw-resize", { right: -5, top: -5 }],
  ["e", "ew-resize", { right: -5, top: "50%", marginTop: -5 }],
  ["se", "nwse-resize", { right: -5, bottom: -5 }],
  ["s", "ns-resize", { left: "50%", bottom: -5, marginLeft: -5 }],
  ["sw", "nesw-resize", { left: -5, bottom: -5 }],
  ["w", "ew-resize", { left: -5, top: "50%", marginTop: -5 }],
];

export const SNAP_PX = 8;

const GRID_TARGET_COLS = 50;
const GRID_MIN_CANVAS = 4;
const GRID_MAX_CANVAS = 400;
const GRID_MIN_SCREEN = 16;
const GRID_MAX_SCREEN = 96;

const NICE_DIGITS = [1, 2, 4, 5] as const;
const NICE_DIGITS_UP = [...NICE_DIGITS].reverse();

function niceStep(x: number): number {
  const exp = Math.floor(Math.log10(x));
  const f = x / 10 ** exp;
  const n = f < 1.42 ? 1 : f < 2.83 ? 2 : f < 4.48 ? 4 : f < 7.08 ? 5 : 10;
  return n * 10 ** exp;
}

function niceAbove(s: number): number {
  const e0 = Math.floor(Math.log10(s));
  for (let e = e0; e <= e0 + 2; e++) {
    for (const d of NICE_DIGITS) {
      const v = d * 10 ** e;
      if (v > s * 1.001) return v;
    }
  }
  return s * 10;
}

function niceBelow(s: number): number {
  const e0 = Math.ceil(Math.log10(s));
  for (let e = e0; e >= e0 - 2; e--) {
    for (const d of NICE_DIGITS_UP) {
      const v = d * 10 ** e;
      if (v < s * 0.999) return v;
    }
  }
  return s / 10;
}

/** 画布像素步长：先按宽度取基准档，再按当前缩放换档。 */
export function gridStepFor(canvasW: number, scale: number): number {
  let s = niceStep(Math.min(GRID_MAX_CANVAS, Math.max(GRID_MIN_CANVAS, canvasW / GRID_TARGET_COLS)));
  for (let g = 0; g < 8; g++) {
    if (s * scale < GRID_MIN_SCREEN && s < canvasW) s = niceAbove(s);
    else if (s * scale > GRID_MAX_SCREEN && s > 1) s = niceBelow(s);
    else break;
  }
  return s;
}

export const ZOOM_STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.75, 1, 1.5, 2, 3, 4];
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export function zoomStep(from: number, dir: 1 | -1): number {
  if (dir === 1) return ZOOM_STEPS.find(s => s > from + 0.001) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find(s => s < from - 0.001) ?? MIN_ZOOM;
}

/** 单轴吸附判定：吸附半径按屏幕像素折算，缩得很小时依然好吸。 */
export function snapAxis(cands: number[], targets: number[], scale: number) {
  let best: { dd: number; t: number; adj: number } | null = null;
  const radius = Math.max(SNAP_PX, Math.round(8 / (scale || 1)));
  for (const c of cands) {
    for (const t of targets) {
      const dd = Math.abs(c - t);
      if (dd <= radius && (!best || dd < best.dd)) best = { dd, t, adj: t - c };
    }
  }
  return best;
}

/** 手柄缩放核心数学：输入画布系位移，输出新矩形 {nx,ny,nw,nh}。
 * 旋转件先把手势逆旋转回部件本地系算新宽高，再绕世界系不动的锚点折回画布坐标。 */
export function resizeTo(
  d: DragState, dx: number, dy: number,
  e: { shiftKey: boolean; altKey: boolean },
  he: boolean, gauge: boolean,
) {
  const hnd = d.handle ?? "se";
  const th = ((d.rot0 ?? 0) * Math.PI) / 180;
  const cos = Math.cos(th), sin = Math.sin(th);
  const ldx = dx * cos + dy * sin;
  const ldy = -dx * sin + dy * cos;
  let lw = d.ow, lh = d.oh;
  if (hnd.includes("e")) lw = d.ow + ldx;
  if (hnd.includes("w")) lw = d.ow - ldx;
  if (hnd.includes("s")) lh = d.oh + ldy;
  if (hnd.includes("n")) lh = d.oh - ldy;
  if (gauge) {
    // 侧边手柄只看横向位移，角手柄取变化更大的轴。
    const dw = lw - d.ow, dh = lh - d.oh;
    const size = hnd.length === 2 && Math.abs(dh) > Math.abs(dw) ? d.ow + dh : lw;
    lw = Math.min(600, Math.max(48, size));
    lh = d.oh * lw / d.ow;
  } else {
    // 只调整正在拖动的轴，保留细进度条、分隔线另一轴的尺寸。
    lw = /[we]/.test(hnd) ? Math.max(1, lw) : d.ow;
    lh = he && /[ns]/.test(hnd) ? Math.max(1, lh) : d.oh;
  }
  if (e.shiftKey && hnd.length === 2 && !gauge) {
    const s = Math.max(lw / d.ow, lh / d.oh);
    lw = d.ow * s;
    lh = he ? Math.max(1, d.oh * s) : d.oh;
  }
  const alt = e.altKey;
  let lx = 0, ly = 0;
  if (alt) { lx = (d.ow - lw) / 2; ly = (d.oh - lh) / 2; }
  else {
    if (hnd.includes("w")) lx = d.ow - lw;
    if (hnd.includes("n")) ly = d.oh - lh;
  }
  const cx = d.cx ?? d.ox + d.ow / 2, cy = d.cy ?? d.oy + d.oh / 2;
  const clx = lx + lw / 2, cly = ly + lh / 2;
  const alx = alt ? d.ow / 2 : hnd.includes("w") ? d.ow : hnd.includes("e") ? 0 : d.ow / 2;
  const aly = alt ? d.oh / 2 : hnd.includes("n") ? d.oh : hnd.includes("s") ? 0 : d.oh / 2;
  const rot = (vx: number, vy: number) => ({ x: vx * cos - vy * sin, y: vx * sin + vy * cos });
  const a = rot(alx - d.ow / 2, aly - d.oh / 2);
  const cc = rot(clx - alx, cly - aly);
  return {
    nx: Math.max(0, Math.round(cx + a.x + cc.x - lw / 2)),
    ny: Math.max(0, Math.round(cy + a.y + cc.y - lh / 2)),
    nw: Math.round(lw),
    nh: Math.round(lh),
  };
}

/** 旋转后的视觉包围盒（多选对齐用）：中心不变，宽高按 |cos|/|sin| 混合。 */
export function rotatedBounds(w: FreePos & NodeBase, r: Rect) {
  const rad = ((w.rotation || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  return {
    cx: (w.x ?? 0) + r.w / 2,
    cy: (w.y ?? 0) + r.h / 2,
    vw: c * r.w + s * r.h,
    vh: s * r.w + c * r.h,
  };
}

export interface SpacingGuide {
  axis: "h" | "v";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dist: number;
}

/** 计算拖动部件与上下左右最近相邻部件的像素间距辅助线（Figma 风格）。 */
export function computeSpacingGuides(active: Rect, others: Rect[], maxDist = 420): SpacingGuide[] {
  const ax1 = active.x, ax2 = active.x + active.w;
  const ay1 = active.y, ay2 = active.y + active.h;
  let left: SpacingGuide | null = null;
  let right: SpacingGuide | null = null;
  let top: SpacingGuide | null = null;
  let bottom: SpacingGuide | null = null;

  for (const r of others) {
    const rx1 = r.x, rx2 = r.x + r.w;
    const ry1 = r.y, ry2 = r.y + r.h;

    // 纵向有投影重叠 → 测左右水平间距
    const ovY1 = Math.max(ay1, ry1), ovY2 = Math.min(ay2, ry2);
    if (ovY2 > ovY1) {
      const midY = Math.round((ovY1 + ovY2) / 2);
      if (rx2 <= ax1) {
        const d = Math.round(ax1 - rx2);
        if (d > 0 && d <= maxDist && (!left || d < left.dist)) {
          left = { axis: "h", x1: rx2, y1: midY, x2: ax1, y2: midY, dist: d };
        }
      } else if (rx1 >= ax2) {
        const d = Math.round(rx1 - ax2);
        if (d > 0 && d <= maxDist && (!right || d < right.dist)) {
          right = { axis: "h", x1: ax2, y1: midY, x2: rx1, y2: midY, dist: d };
        }
      }
    }

    // 横向有投影重叠 → 测上下垂直间距
    const ovX1 = Math.max(ax1, rx1), ovX2 = Math.min(ax2, rx2);
    if (ovX2 > ovX1) {
      const midX = Math.round((ovX1 + ovX2) / 2);
      if (ry2 <= ay1) {
        const d = Math.round(ay1 - ry2);
        if (d > 0 && d <= maxDist && (!top || d < top.dist)) {
          top = { axis: "v", x1: midX, y1: ry2, x2: midX, y2: ay1, dist: d };
        }
      } else if (ry1 >= ay2) {
        const d = Math.round(ry1 - ay2);
        if (d > 0 && d <= maxDist && (!bottom || d < bottom.dist)) {
          bottom = { axis: "v", x1: midX, y1: ay2, x2: midX, y2: ry1, dist: d };
        }
      }
    }
  }
  return [left, right, top, bottom].filter((g): g is SpacingGuide => g !== null);
}
