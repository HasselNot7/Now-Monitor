// 曲线平滑滚动、Y 轴峰值缓动与单调三次样条（spark / multispark / cards 共用）。
// 解决原 makeTween 按数组下标垂直插值 + 窗口峰值突变导致的整条曲线上下跳动问题：
//   1. 历史数据点保持原 Y 坐标，随新采样到来以恒定步距平滑向左平移；
//   2. 百分比指标默认固定 0~100% 量程，网速/功耗等无上限指标平滑追踪窗口峰值；
//   3. Fritsch-Carlson 单调三次样条绘制顺滑曲线且保证不越界（不冲破 0 或 100）。
import { state, frameInterval } from './core.js';

const SCROLL_MS = 900;         // 与 1000ms 采样周期衔接的连续左移时长
const scrollSeeds = new Map(); // key -> { tick, peaks }

// 曲线 Y 轴定标：支持自定义量程下限 min 与上限 ceiling（按显示单位）；
// 未自定义上限且未开 autoScale 时，优先使用注册表固定物理量程（% 0~100、温度 0~110/120）避免曲线跳动；
// 无上限指标（网速/功耗/频率）或开启 autoScale 时，平滑追踪窗口峰值并留 8% 顶余量。
export function curveBounds(values, metric, autoScale, minVal = 0, ceilingVal = 0) {
  const div = metric?.divide || 1;
  const lo = Number.isFinite(minVal) && minVal !== 0 ? minVal * div : 0;
  let hi;
  if (Number.isFinite(ceilingVal) && ceilingVal > 0) {
    hi = ceilingVal * div;
  } else if (!autoScale && metric?.range && metric.range[1] > lo) {
    hi = metric.range[1];
  } else if (!autoScale && metric?.unit === '%') {
    hi = 100;
  } else {
    const mx = Math.max(lo, ...values.filter(Number.isFinite));
    if (metric?.unit === '%') hi = Math.max(lo + 20, Math.min(100, mx * 1.1));
    else hi = mx > lo ? lo + (mx - lo) * 1.08 : lo + 1;
  }
  if (!(hi > lo)) hi = lo + 1;
  return [lo, hi];
}

export function curvePeak(values, metric, autoScale) {
  return curveBounds(values, metric, autoScale, 0, 0)[1];
}

// 水平滚动调度器：tick 未推进（首帧/缩略图/编辑器切样式）立即静止绘制、零 rAF；
// tick 推进后在 SCROLL_MS 内线性左移 1 格，同时用 easeOutCubic 平滑过渡 Y 轴峰值。
export function makeScroller(key, host) {
  const seed = scrollSeeds.get(key);
  let lastTick = seed ? seed.tick : state.tickSeq;
  let curPeaks = seed ? seed.peaks.slice() : [];
  let raf = 0;

  return {
    render(targetPeaks, draw) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      const advanced = state.tickSeq !== lastTick;
      lastTick = state.tickSeq;

      if (!state.motion || !advanced || !curPeaks.length) {
        curPeaks = targetPeaks.slice();
        scrollSeeds.set(key, { tick: lastTick, peaks: curPeaks.slice() });
        draw(1, curPeaks);
        return;
      }

      const fromPeaks = targetPeaks.map((tp, i) =>
        (i < curPeaks.length && Number.isFinite(curPeaks[i]) && curPeaks[i] > 0) ? curPeaks[i] : tp);
      const t0 = performance.now();
      let last = -Infinity;

      const step = now => {
        if (host && !host.isConnected) { raf = 0; return; }
        const scrollDur = Math.max(150, Math.min((state.refreshMs || 1000) * 0.9, state.motion * 2.25));
        const p = state.motion ? Math.min(1, (now - t0) / scrollDur) : 1;
        if (p < 1 && now - last < frameInterval()) { raf = requestAnimationFrame(step); return; }
        last = now;
        const ep = 1 - (1 - p) ** 3;
        const peaks = targetPeaks.map((tp, i) => fromPeaks[i] + (tp - fromPeaks[i]) * ep);
        curPeaks = peaks;
        scrollSeeds.set(key, { tick: lastTick, peaks: curPeaks.slice() });
        draw(p, peaks);
        raf = p < 1 ? requestAnimationFrame(step) : 0;
      };
      step(performance.now());
    },
  };
}

// Fritsch-Carlson 单调三次样条切线（dy/dx），保证平滑且不产生过冲伪影
function monotoneTangents(pts) {
  const n = pts.length;
  const dx = new Array(n - 1);
  const s = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    s[i] = dx[i] > 0 ? (pts[i + 1].y - pts[i].y) / dx[i] : 0;
  }
  const m = new Array(n);
  m[0] = s[0];
  m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] = s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) * 0.5;
  }
  for (let i = 0; i < n - 1; i++) {
    if (s[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / s[i];
      const b = m[i + 1] / s[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const k = 3 / h;
        m[i] = k * a * s[i];
        m[i + 1] = k * b * s[i];
      }
    }
  }
  return { dx, m };
}

function traceRun(ctx, pts, smooth, tangents, move = true) {
  if (move) ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) return;
  if (!smooth || pts.length === 2 || !tangents) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    return;
  }
  const { dx, m } = tangents;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = dx[i] / 3;
    ctx.bezierCurveTo(
      pts[i].x + d, pts[i].y + m[i] * d,
      pts[i + 1].x - d, pts[i + 1].y - m[i + 1] * d,
      pts[i + 1].x, pts[i + 1].y,
    );
  }
}

function evalHermite(p0, p1, m0, m1, t) {
  const h = p1.x - p0.x;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0.y
    + (t3 - 2 * t2 + t) * h * m0
    + (-2 * t3 + 3 * t2) * p1.y
    + (t3 - t2) * h * m1;
}

// 为 #hex / rgb() / hsl() 附带透明度，用于绘制面积图渐变；未知写法返回 null 回退 globalAlpha
function colorAlpha(color, alpha) {
  const s = String(color || '').trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const raw = hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1];
    const n = parseInt(raw, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/).filter(Boolean);
    if (parts.length >= 3) return `rgba(${parts[0]},${parts[1]},${parts[2]},${alpha})`;
  }
  const hsl = /^hsla?\(([^)]+)\)$/i.exec(s);
  if (hsl) {
    const body = hsl[1].replace(/\s*\/\s*[^)]+$/, '');
    return `hsl(${body} / ${alpha})`;
  }
  return null;
}

/**
 * 绘制一条平滑水平滚动的面积/折线序列。
 * opts:
 *   buf        数值数组（长度最多 samples + 1，可含 null 断线）
 *   samples    可见窗口采样点数
 *   p          水平滚动进度 [0, 1]（0 = 新点刚进右缘，1 = 停稳）
 *   left/right 水平绘制与裁切区间
 *   top/bottom 垂直裁切区间
 *   baseY      面积填充基线 Y（常规图 = bottom，镜像图 = mid）
 *   py         value -> Y 坐标函数
 *   color      线条/填充/端点颜色
 *   fill       是否填充曲线下面积
 *   fillAlpha  顶部填充透明度（默认 0.28）
 *   lineWidth  线宽（默认 1.75）
 *   smooth     是否启用单调三次样条（默认 true）
 *   tipRadius  右缘高亮圆点半径（0 = 不画）
 */
export function drawScrollCurve(ctx, opts) {
  const {
    buf, samples, p, left, right, top = 0, bottom, baseY, py, color,
    fill = true, gradient = true, fillAlpha = 0.28, lineWidth = 1.75, smooth = true, tipRadius = 0,
  } = opts;
  const len = buf ? buf.length : 0;
  if (!len) return;

  const drawW = Math.max(1, right - left);
  const stepX = drawW / Math.max(1, samples - 1);
  const offset = len > 1 ? (1 - p) * stepX : 0;
  const px = i => right - (len - 1 - i) * stepX + offset;

  let tipPos = null;

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, drawW, Math.max(1, bottom - top));
  ctx.clip();

  let run = [];
  const flush = () => {
    if (!run.length) return;
    if (run.length === 1) {
      const pt = run[0];
      if (pt.x >= left - 2 && pt.x <= right + 2) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(2, tipRadius || 2), 0, Math.PI * 2);
        ctx.fill();
      }
      if (pt.i === len - 1 && pt.x <= right + 0.5) tipPos = { x: pt.x, y: pt.y };
      run = [];
      return;
    }

    const tangents = smooth && run.length > 2 ? monotoneTangents(run) : null;

    if (fill) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(run[0].x, baseY);
      ctx.lineTo(run[0].x, run[0].y);
      traceRun(ctx, run, smooth, tangents, false);
      ctx.lineTo(run[run.length - 1].x, baseY);
      ctx.closePath();

      // 计算该段离基线最远的 Y，做柔和渐变填充
      let farY = baseY;
      for (const pt of run) {
        if (Math.abs(pt.y - baseY) > Math.abs(farY - baseY)) farY = pt.y;
      }
      const topCol = gradient ? colorAlpha(color, fillAlpha) : null;
      const botCol = gradient ? colorAlpha(color, 0.02) : null;
      if (topCol && botCol && Math.abs(farY - baseY) > 2) {
        const grad = ctx.createLinearGradient(0, farY, 0, baseY);
        grad.addColorStop(0, topCol);
        grad.addColorStop(1, botCol);
        ctx.fillStyle = grad;
      } else {
        ctx.globalAlpha = fillAlpha * 0.72;
        ctx.fillStyle = color;
      }
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    traceRun(ctx, run, smooth, tangents);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // 若本段包含最新采样点，精准定位曲线与右边界 x=right 的交点用于绘制末端亮圆点
    const lastPt = run[run.length - 1];
    if (lastPt.i === len - 1) {
      if (lastPt.x <= right + 0.01) {
        tipPos = { x: lastPt.x, y: lastPt.y };
      } else {
        const prevPt = run[run.length - 2];
        if (prevPt.x <= right && lastPt.x > prevPt.x) {
          const t = Math.max(0, Math.min(1, (right - prevPt.x) / (lastPt.x - prevPt.x)));
          const y = tangents
            ? evalHermite(prevPt, lastPt, tangents.m[run.length - 2], tangents.m[run.length - 1], t)
            : prevPt.y + (lastPt.y - prevPt.y) * t;
          tipPos = { x: right, y };
        }
      }
    }
    run = [];
  };

  for (let i = 0; i < len; i++) {
    const v = buf[i];
    if (v == null || !Number.isFinite(v)) flush();
    else run.push({ i, x: px(i), y: py(v) });
  }
  flush();
  ctx.restore();

  if (tipRadius > 0 && tipPos) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(tipPos.x, tipPos.y, tipRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
