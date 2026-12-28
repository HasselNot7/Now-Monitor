import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type React from "react";
import type { CurveAnchor, CurveWidget, NodeBase, StyledWidget } from "../types";
import type { Rect } from "./geometry";
import {
  buildAbsSvgPath,
  nearestPointOnCurve,
  packAnchorsToWidget,
  rotatePoint,
  snapAngle45,
  splitCurveAt,
  toAbsAnchors,
  toggleAnchorMode,
  updateHandle,
} from "./curveMath";
import type { AbsAnchor } from "./curveMath";

export interface CurveCommitGeom {
  x: number;
  y: number;
  w: number;
  h: number;
  points: CurveAnchor[];
  closed?: boolean;
  smooth?: boolean;
}

/** Photoshop 风格钢笔工具绘制层（drawing=true 时覆盖在画板上）：
 * - 单击：放置尖角锚点
 * - 按住拖拽：放置平滑锚点并实时拉出对称贝塞尔切线手柄（Alt 折断手柄，Shift 45° 吸附）
 * - 橡皮带预览：实时显示下一段三次贝塞尔曲线走向
 * - 点击起点（≥3点）：自动闭合路径并完成；双击 / Enter 完成开放路径；Backspace 撤销上一点 */
export function CurvePenDrawOverlay({
  canvasW,
  canvasH,
  pvScale,
  hudHost,
  onCancel,
  onFinish,
}: {
  canvasW: number;
  canvasH: number;
  pvScale: number;
  hudHost: HTMLDivElement | null;
  onCancel: () => void;
  onFinish: (geom: CurveCommitGeom) => void;
}) {
  const [anchors, setAnchors] = useState<AbsAnchor[]>([]);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [closingHover, setClosingHover] = useState(false);
  const [pullingIdx, setPullingIdx] = useState<number | null>(null);
  const anchorsRef = useRef<AbsAnchor[]>([]);
  anchorsRef.current = anchors;
  const wrapRef = useRef<HTMLDivElement>(null);

  const commit = (list: AbsAnchor[], closed: boolean) => {
    if (list.length < 2) return;
    const packed = packAnchorsToWidget(list, canvasW, canvasH, true, closed);
    onFinish({ ...packed, smooth: true, closed });
    setAnchors([]);
    setCursor(null);
    setClosingHover(false);
    setPullingIdx(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setAnchors([]);
        setCursor(null);
        onCancel();
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (anchorsRef.current.length >= 2) commit(anchorsRef.current, false);
      } else if (e.key === "Backspace" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z")) {
        if (anchorsRef.current.length) {
          e.preventDefault();
          e.stopPropagation();
          setAnchors(prev => prev.slice(0, -1));
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasW, canvasH, onCancel, onFinish]);

  const toCanvas = (clientX: number, clientY: number): [number, number] => {
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return [0, 0];
    return [
      Math.max(0, Math.min(canvasW, (clientX - box.left) / pvScale)),
      Math.max(0, Math.min(canvasH, (clientY - box.top) / pvScale)),
    ];
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();

    let [cx, cy] = toCanvas(e.clientX, e.clientY);
    const curList = anchorsRef.current;

    // 接近起点且 >=3 个锚点 → 闭合路径（支持按住拖出终点切线再松手，同 PS）
    if (curList.length >= 3) {
      const first = curList[0];
      if (Math.hypot(cx - first.x, cy - first.y) <= 10 / pvScale) {
        const sx = e.clientX, sy = e.clientY;
        const baseFirst = { ...first };
        let dragged = false;
        setPullingIdx(0);
        const move = (ev: MouseEvent) => {
          if (!dragged && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
          dragged = true;
          let [mx, my] = toCanvas(ev.clientX, ev.clientY);
          if (ev.shiftKey) [mx, my] = snapAngle45(baseFirst.x, baseFirst.y, mx, my);
          const dx = mx - baseFirst.x, dy = my - baseFirst.y;
          setAnchors(prev => prev.map((a, idx) => idx === 0
            ? { ...a, mode: ev.altKey ? "corner" : "smooth", out: [dx, dy], in: ev.altKey ? a.in : [-dx, -dy] }
            : a));
        };
        const up = () => {
          window.removeEventListener("mousemove", move);
          window.removeEventListener("mouseup", up);
          commit(anchorsRef.current, true);
        };
        window.addEventListener("mousemove", move);
        window.addEventListener("mouseup", up);
        return;
      }
    }

    if (e.shiftKey && curList.length) {
      const prev = curList[curList.length - 1];
      [cx, cy] = snapAngle45(prev.x, prev.y, cx, cy);
      cx = Math.max(0, Math.min(canvasW, cx));
      cy = Math.max(0, Math.min(canvasH, cy));
    }

    // 双击第二下落在末点附近时不重复落点
    const tail = curList[curList.length - 1];
    if (tail && Math.hypot(cx - tail.x, cy - tail.y) < 4 / pvScale) return;

    const newIdx = curList.length;
    const placed: AbsAnchor = { x: cx, y: cy, mode: "corner" };
    setAnchors(prev => [...prev, placed]);
    setPullingIdx(newIdx);

    const sx = e.clientX, sy = e.clientY;
    let dragged = false;
    const move = (ev: MouseEvent) => {
      if (!dragged && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      dragged = true;
      let [mx, my] = toCanvas(ev.clientX, ev.clientY);
      if (ev.shiftKey) [mx, my] = snapAngle45(cx, cy, mx, my);
      const dx = mx - cx, dy = my - cy;
      setAnchors(prev => prev.map((a, idx) => idx === newIdx
        ? {
          ...a,
          mode: ev.altKey ? "corner" : "smooth",
          out: [dx, dy],
          in: ev.altKey ? a.in : [-dx, -dy],
        }
        : a));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setPullingIdx(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (pullingIdx !== null) return;
    let [cx, cy] = toCanvas(e.clientX, e.clientY);
    if (e.shiftKey && anchors.length) {
      const prev = anchors[anchors.length - 1];
      [cx, cy] = snapAngle45(prev.x, prev.y, cx, cy);
    }
    const nearFirst = anchors.length >= 3
      && Math.hypot(cx - anchors[0].x, cy - anchors[0].y) <= 10 / pvScale;
    setClosingHover(nearFirst);
    setCursor(nearFirst ? [anchors[0].x, anchors[0].y] : [cx, cy]);
  };

  const inv = 1 / pvScale;
  const activeAnchor = pullingIdx !== null ? anchors[pullingIdx] : anchors[anchors.length - 1];
  const rubberBandD = (() => {
    if (!anchors.length || !cursor || pullingIdx !== null) return "";
    const last = anchors[anchors.length - 1];
    const target: AbsAnchor = closingHover
      ? anchors[0]
      : { x: cursor[0], y: cursor[1], mode: "corner" };
    return buildAbsSvgPath([last, target], true, false);
  })();

  const hudBar = (
    <div
      className="pointer-events-auto flex items-center gap-2 whitespace-nowrap rounded-full border border-white/15 bg-[#171c25]/95 px-3 py-1 text-xs text-[#dee5f0] shadow-lg backdrop-blur-sm"
      onMouseDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
    >
      <span className="text-[#9fb0c8]">
        {closingHover
          ? "点击起点闭合路径（按住可拉切线手柄）"
          : anchors.length === 0
            ? "钢笔工具：单击落尖角 · 按住拖拽拉贝塞尔曲线"
            : `已落 ${anchors.length} 点 · 按住拖拽拉弧线 · Alt 折断手柄 · Shift 45°`}
      </span>
      {anchors.length >= 1 && (
        <button
          type="button"
          className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-[#cfd8e6] hover:bg-white/20"
          onClick={() => setAnchors(prev => prev.slice(0, -1))}
        >撤销点</button>
      )}
      {anchors.length >= 3 && (
        <button
          type="button"
          className="rounded-md bg-[#98c379]/20 px-2 py-0.5 text-[11px] font-medium text-[#b5dc99] hover:bg-[#98c379]/30"
          onClick={() => commit(anchorsRef.current, true)}
        >闭合</button>
      )}
      {anchors.length >= 2 && (
        <button
          type="button"
          className="rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-primary-foreground"
          onClick={() => commit(anchorsRef.current, false)}
        >完成</button>
      )}
      <button
        type="button"
        className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-[#cfd8e6] hover:bg-white/20"
        onClick={() => { setAnchors([]); setCursor(null); onCancel(); }}
      >取消</button>
    </div>
  );

  return (
    <>
      <div
        ref={wrapRef}
        className="absolute inset-0 z-50 cursor-crosshair select-none"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => { setCursor(null); setClosingHover(false); }}
        onDoubleClick={e => {
          e.stopPropagation();
          if (anchorsRef.current.length >= 2) commit(anchorsRef.current, false);
        }}
      >
        <svg
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          viewBox={`0 0 ${canvasW} ${canvasH}`}
        >
          {rubberBandD && (
            <path
              d={rubberBandD}
              fill="none"
              stroke="#61afef"
              strokeWidth={Math.max(1.2, 1.5 * inv)}
              strokeDasharray={`${5 * inv} ${4 * inv}`}
              strokeLinecap="round"
              opacity={0.85}
            />
          )}

          {anchors.length >= 2 && (
            <path
              d={buildAbsSvgPath(anchors, true, false)}
              fill="none"
              stroke="#98c379"
              strokeWidth={Math.max(2, 2.5 * inv)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activeAnchor && (activeAnchor.in || activeAnchor.out) && (
            <g>
              {activeAnchor.in && <>
                <line
                  x1={activeAnchor.x} y1={activeAnchor.y}
                  x2={activeAnchor.x + activeAnchor.in[0]} y2={activeAnchor.y + activeAnchor.in[1]}
                  stroke="#61afef" strokeWidth={1.2 * inv} opacity={0.9}
                />
                <circle
                  cx={activeAnchor.x + activeAnchor.in[0]} cy={activeAnchor.y + activeAnchor.in[1]}
                  r={3.5 * inv} fill="#171c25" stroke="#61afef" strokeWidth={1.5 * inv}
                />
              </>}
              {activeAnchor.out && <>
                <line
                  x1={activeAnchor.x} y1={activeAnchor.y}
                  x2={activeAnchor.x + activeAnchor.out[0]} y2={activeAnchor.y + activeAnchor.out[1]}
                  stroke="#61afef" strokeWidth={1.2 * inv} opacity={0.9}
                />
                <circle
                  cx={activeAnchor.x + activeAnchor.out[0]} cy={activeAnchor.y + activeAnchor.out[1]}
                  r={3.5 * inv} fill="#61afef" stroke="#ffffff" strokeWidth={1.2 * inv}
                />
              </>}
            </g>
          )}

          {anchors.map((a, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === anchors.length - 1;
            const sz = 4 * inv;
            return (
              <g key={idx}>
                {isFirst && closingHover && (
                  <circle
                    cx={a.x} cy={a.y} r={9 * inv}
                    fill="rgba(152,195,121,0.18)" stroke="#98c379" strokeWidth={1.6 * inv}
                  />
                )}
                {a.mode === "smooth" ? (
                  <circle
                    cx={a.x} cy={a.y} r={sz}
                    fill={isLast ? "#61afef" : "#ffffff"}
                    stroke={isLast ? "#ffffff" : "#61afef"}
                    strokeWidth={1.6 * inv}
                  />
                ) : (
                  <rect
                    x={a.x - sz} y={a.y - sz} width={sz * 2} height={sz * 2} rx={1 * inv}
                    fill={isLast ? "#61afef" : "#ffffff"}
                    stroke={isLast ? "#ffffff" : "#61afef"}
                    strokeWidth={1.6 * inv}
                  />
                )}
              </g>
            );
          })}
        </svg>
        {!hudHost && <div className="absolute left-1/2 top-2.5 -translate-x-1/2">{hudBar}</div>}
      </div>
      {hudHost && createPortal(hudBar, hudHost)}
    </>
  );
}

/** Photoshop 直接选择 / 贝塞尔锚点交互层（挂在选中 curve 的 .stage-item 内部）：
 * - viewBox 严格等于部件自身 `0 0 W H`，与渲染器 curve.js 完全同源、1:1 零偏移
 * - 拖拽外溢通过 SVG overflow="visible" 自由绘制，60fps 零卡顿实时跟手，松手一次打包提交
 * - 拖拽切线手柄：smooth 保持共线；按住 Alt 折断为独立尖角手柄；按住 Shift 45° 吸附
 * - 点击曲线路径：De Casteljau 精准插点，不改变原曲线形状
 * - 双击锚点：平滑 ↔ 尖角一键转换；Delete / Backspace 删除当前选中锚点 */
export function CurveEditOverlay({
  widgetIndex,
  widget,
  rect,
  canvasW,
  canvasH,
  pvScale,
  canvasBoxRef,
  frameRef,
  boxRef,
  hudHost,
  onBeginEdit,
  onCommit,
}: {
  widgetIndex: number;
  widget: CurveWidget & NodeBase & StyledWidget;
  rect: Rect;
  canvasW: number;
  canvasH: number;
  pvScale: number;
  canvasBoxRef: React.RefObject<HTMLDivElement | null>;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  boxRef: HTMLDivElement | undefined;
  hudHost: HTMLDivElement | null;
  onBeginEdit: () => void;
  onCommit: () => void;
}) {
  const smooth = (widget.smooth ?? true) !== false;
  const closed = !!(widget.closed ?? false);
  const rot = widget.rotation ?? 0;
  const thickness = Math.max(1, Math.min(24, widget.thickness ?? 2));

  // 以草稿实时几何为准，确保提交松手瞬间与新 points 100% 同步无 1 帧闪烁
  const effRect: Rect = {
    x: widget.x ?? rect.x,
    y: widget.y ?? rect.y,
    w: Math.max(20, widget.w ?? rect.w),
    h: Math.max(20, widget.h ?? rect.h),
  };

  const [selAnchor, setSelAnchor] = useState<number | null>(null);
  const [liveAnchors, setLiveAnchors] = useState<AbsAnchor[] | null>(null);
  const [hoverInsert, setHoverInsert] = useState<{ seg: number; t: number; x: number; y: number } | null>(null);

  const liveRef = useRef<AbsAnchor[] | null>(null);
  liveRef.current = liveAnchors;

  useEffect(() => {
    setSelAnchor(null);
    setLiveAnchors(null);
    setHoverInsert(null);
  }, [widgetIndex]);

  const baseAnchors = toAbsAnchors(widget.points, effRect, smooth, closed);
  const anchors = liveAnchors ?? baseAnchors;
  const cx = effRect.x + effRect.w / 2;
  const cy = effRect.y + effRect.h / 2;

  const hideIframeHost = () => {
    const host = frameRef.current?.contentDocument?.querySelector(
      `[data-wi="${widgetIndex}"]`,
    ) as HTMLElement | null;
    if (host) host.style.visibility = "hidden";
    return host;
  };

  const applyAndCommit = (nextAnchors: AbsAnchor[], withHistory: boolean) => {
    if (withHistory) onBeginEdit();
    const packed = packAnchorsToWidget(nextAnchors, canvasW, canvasH, smooth, closed);
    widget.x = packed.x;
    widget.y = packed.y;
    widget.w = packed.w;
    widget.h = packed.h;
    widget.points = packed.points;
    if (boxRef) {
      boxRef.style.left = packed.x * pvScale + "px";
      boxRef.style.top = packed.y * pvScale + "px";
      boxRef.style.width = packed.w * pvScale + "px";
      boxRef.style.height = packed.h * pvScale + "px";
    }
    onCommit();
  };

  // Delete / Backspace 删除当前选中锚点（阻止误删整个曲线部件）
  useEffect(() => {
    if (selAnchor === null) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.matches("input,textarea,select") || t?.isContentEditable) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        const cur = liveRef.current ?? toAbsAnchors(widget.points, effRect, smooth, closed);
        if (cur.length <= 2) return;
        e.preventDefault();
        e.stopPropagation();
        const next = cur.filter((_, idx) => idx !== selAnchor);
        setSelAnchor(Math.min(selAnchor, next.length - 1));
        applyAndCommit(next, true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSelAnchor(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selAnchor, widget, effRect.x, effRect.y, effRect.w, effRect.h, smooth, closed, canvasW, canvasH, pvScale]);

  const clientToCanvas = (clientX: number, clientY: number): [number, number] => {
    const box = canvasBoxRef.current?.getBoundingClientRect();
    if (!box) return [0, 0];
    const ax = (clientX - box.left) / pvScale;
    const ay = (clientY - box.top) / pvScale;
    return rot ? rotatePoint(ax, ay, cx, cy, -rot) : [ax, ay];
  };

  // 拖拽锚点（60fps 本地状态渲染，松手一次打包提交）
  const startAnchorDrag = (e: React.MouseEvent, idx: number) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setSelAnchor(idx);
    setHoverInsert(null);

    const init = anchors.map(a => ({
      ...a,
      in: a.in ? ([a.in[0], a.in[1]] as [number, number]) : undefined,
      out: a.out ? ([a.out[0], a.out[1]] as [number, number]) : undefined,
    }));
    const [sx, sy] = clientToCanvas(e.clientX, e.clientY);
    const orig = init[idx];
    let moved = false;
    let hiddenHost: HTMLElement | null = null;

    const move = (ev: MouseEvent) => {
      const [mx, my] = clientToCanvas(ev.clientX, ev.clientY);
      let nx = orig.x + (mx - sx);
      let ny = orig.y + (my - sy);
      if (ev.shiftKey) {
        [nx, ny] = snapAngle45(orig.x, orig.y, nx, ny);
      }
      nx = Math.max(0, Math.min(canvasW, nx));
      ny = Math.max(0, Math.min(canvasH, ny));
      if (!moved && Math.hypot(nx - orig.x, ny - orig.y) < 0.8 / pvScale) return;
      if (!moved) {
        moved = true;
        onBeginEdit();
        hiddenHost = hideIframeHost();
      }
      const next = init.map((a, i) => i === idx ? { ...a, x: nx, y: ny } : a);
      liveRef.current = next;
      setLiveAnchors(next);
    };

    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (moved && liveRef.current) {
        const finalAnchors = liveRef.current;
        applyAndCommit(finalAnchors, false);
        setLiveAnchors(null);
        // 兜底：若 iframe 未重建，250ms 后恢复可见
        const h = hiddenHost;
        if (h) setTimeout(() => { if (h.isConnected) h.style.visibility = ""; }, 250);
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // 拖拽贝塞尔切线手柄（in / out）
  const startHandleDrag = (e: React.MouseEvent, idx: number, side: "in" | "out") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setSelAnchor(idx);
    setHoverInsert(null);

    const init = anchors.map(a => ({
      ...a,
      in: a.in ? ([a.in[0], a.in[1]] as [number, number]) : undefined,
      out: a.out ? ([a.out[0], a.out[1]] as [number, number]) : undefined,
    }));
    const orig = init[idx];
    let moved = false;
    let hiddenHost: HTMLElement | null = null;

    const move = (ev: MouseEvent) => {
      let [mx, my] = clientToCanvas(ev.clientX, ev.clientY);
      if (ev.shiftKey) [mx, my] = snapAngle45(orig.x, orig.y, mx, my);
      const dx = mx - orig.x;
      const dy = my - orig.y;
      if (!moved) {
        moved = true;
        onBeginEdit();
        hiddenHost = hideIframeHost();
      }
      const updated = updateHandle(orig, side, dx, dy, ev.altKey, false);
      const next = init.map((a, i) => i === idx ? updated : a);
      liveRef.current = next;
      setLiveAnchors(next);
    };

    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      if (moved && liveRef.current) {
        const finalAnchors = liveRef.current;
        applyAndCommit(finalAnchors, false);
        setLiveAnchors(null);
        const h = hiddenHost;
        if (h) setTimeout(() => { if (h.isConnected) h.style.visibility = ""; }, 250);
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const handlePathHover = (e: React.MouseEvent) => {
    if (liveRef.current) return;
    const [mx, my] = clientToCanvas(e.clientX, e.clientY);
    if (anchors.some(a => Math.hypot(a.x - mx, a.y - my) < 12 / pvScale)) {
      setHoverInsert(null);
      return;
    }
    const hit = nearestPointOnCurve(anchors, smooth, closed, mx, my);
    if (hit && hit.dist <= 12 / pvScale) {
      setHoverInsert({ seg: hit.seg, t: hit.t, x: hit.x, y: hit.y });
    } else {
      setHoverInsert(null);
    }
  };

  const handlePathClick = (e: React.MouseEvent) => {
    if (e.button !== 0 || liveRef.current) return;
    const [mx, my] = clientToCanvas(e.clientX, e.clientY);
    if (anchors.some(a => Math.hypot(a.x - mx, a.y - my) < 12 / pvScale)) return;
    const hit = nearestPointOnCurve(anchors, smooth, closed, mx, my);
    if (!hit || hit.dist > 14 / pvScale) return;
    e.stopPropagation();
    e.preventDefault();
    const { anchors: next, insertedIndex } = splitCurveAt(anchors, hit.seg, hit.t, smooth, closed);
    setSelAnchor(insertedIndex);
    setHoverInsert(null);
    applyAndCommit(next, true);
  };

  // 将画布绝对坐标转换到本部件局部 SVG 坐标（0..effRect.w, 0..effRect.h）
  const localAnchors: AbsAnchor[] = anchors.map(a => ({
    ...a,
    x: a.x - effRect.x,
    y: a.y - effRect.y,
  }));

  const inv = 1 / pvScale;
  const pathD = buildAbsSvgPath(localAnchors, smooth, closed);
  const strokeColor = (typeof widget.style?.accent === "string" && widget.style.accent) || "#98c379";
  const dash = widget.dash ?? "solid";
  const dashArray = dash === "dashed"
    ? `${(thickness * 3.5).toFixed(1)} ${(thickness * 2.4).toFixed(1)}`
    : dash === "dotted"
      ? `0.1 ${(thickness * 2.3).toFixed(1)}`
      : undefined;

  const n = localAnchors.length;
  const showHandleFor = (idx: number, side: "in" | "out"): boolean => {
    if (!smooth || selAnchor === null) return false;
    if (idx === selAnchor) return true;
    const prevIdx = closed ? (selAnchor - 1 + n) % n : selAnchor - 1;
    const nextIdx = closed ? (selAnchor + 1) % n : selAnchor + 1;
    if (side === "out" && idx === prevIdx) return true;
    if (side === "in" && idx === nextIdx) return true;
    return false;
  };

  const activeAnchorObj = selAnchor !== null ? anchors[selAnchor] : null;
  const anchorHud = activeAnchorObj && !liveAnchors ? (
    <div
      className="pointer-events-auto flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-[#171c25]/95 px-3 py-1 text-xs text-[#dee5f0] shadow-lg backdrop-blur-sm"
      onMouseDown={e => e.stopPropagation()}
    >
      <span className="text-[#9fb0c8]">锚点 {(selAnchor ?? 0) + 1}/{anchors.length}</span>
      {smooth && (
        <button
          type="button"
          className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-[#dbe4f3] hover:bg-white/20"
          onClick={() => {
            if (selAnchor === null) return;
            applyAndCommit(toggleAnchorMode(anchors, selAnchor, closed), true);
          }}
        >
          {activeAnchorObj.mode === "smooth" && (activeAnchorObj.in || activeAnchorObj.out)
            ? "转为尖角" : "转为平滑"}
        </button>
      )}
      {anchors.length > 2 && (
        <button
          type="button"
          className="rounded-md bg-danger/20 px-2 py-0.5 text-[11px] text-[#ff9aa2] hover:bg-danger/30"
          onClick={() => {
            if (selAnchor === null) return;
            const next = anchors.filter((_, i) => i !== selAnchor);
            setSelAnchor(Math.min(selAnchor, next.length - 1));
            applyAndCommit(next, true);
          }}
        >删除锚点</button>
      )}
      <span className="text-[11px] text-[#7f8da3]">· Alt 折断手柄 · 点击路径插点 · 双击切换平/尖</span>
    </div>
  ) : null;

  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0 z-30 size-full overflow-visible"
        viewBox={`0 0 ${effRect.w} ${effRect.h}`}
        preserveAspectRatio="none"
      >
        {/* 拖拽实时预览曲线（60fps 零卡顿） */}
        {liveAnchors && (
          <>
            {widget.style?.fill === true && (
              <path
                d={closed ? pathD : `${pathD} Z`}
                fill={strokeColor}
                fillOpacity={Math.max(0.05, Math.min(1, Number(widget.style?.fill_alpha ?? 16) / 100))}
                stroke="none"
              />
            )}
            <path
              d={pathD}
              fill="none"
              stroke={strokeColor}
              strokeWidth={thickness}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={dashArray}
            />
          </>
        )}

        {/* 细矢量骨架线 */}
        <path
          d={pathD}
          fill="none"
          stroke="#61afef"
          strokeWidth={1.25 * inv}
          opacity={liveAnchors ? 0.85 : 0.45}
        />

        {/* 透明加粗命中区：悬停路径显示 + 插点预览，单击 De Casteljau 精准插点 */}
        <path
          d={pathD}
          fill="none"
          stroke="transparent"
          strokeWidth={Math.max(12 * inv, thickness + 6 * inv)}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ pointerEvents: "stroke", cursor: hoverInsert ? "copy" : "default" }}
          onMouseMove={handlePathHover}
          onMouseLeave={() => setHoverInsert(null)}
          onMouseDown={handlePathClick}
        />

        {/* 路径上悬停插点预览 */}
        {hoverInsert && !liveAnchors && (
          <g className="pointer-events-none">
            <circle
              cx={hoverInsert.x - effRect.x} cy={hoverInsert.y - effRect.y} r={5.5 * inv}
              fill="#171c25" stroke="#61afef" strokeWidth={1.6 * inv}
            />
            <line
              x1={hoverInsert.x - effRect.x - 2.6 * inv} y1={hoverInsert.y - effRect.y}
              x2={hoverInsert.x - effRect.x + 2.6 * inv} y2={hoverInsert.y - effRect.y}
              stroke="#61afef" strokeWidth={1.3 * inv}
            />
            <line
              x1={hoverInsert.x - effRect.x} y1={hoverInsert.y - effRect.y - 2.6 * inv}
              x2={hoverInsert.x - effRect.x} y2={hoverInsert.y - effRect.y + 2.6 * inv}
              stroke="#61afef" strokeWidth={1.3 * inv}
            />
          </g>
        )}

        {/* 贝塞尔切线臂 + 控点圆环 */}
        {localAnchors.map((a, idx) => (
          <g key={`h-${idx}`}>
            {a.in && showHandleFor(idx, "in") && (
              <g>
                <line
                  x1={a.x} y1={a.y}
                  x2={a.x + a.in[0]} y2={a.y + a.in[1]}
                  stroke="#61afef" strokeWidth={1.15 * inv} opacity={0.85}
                />
                <circle
                  cx={a.x + a.in[0]} cy={a.y + a.in[1]}
                  r={4 * inv}
                  fill="#171c25" stroke="#61afef" strokeWidth={1.6 * inv}
                  style={{ pointerEvents: "all", cursor: "grab" }}
                  onMouseDown={e => startHandleDrag(e, idx, "in")}
                >
                  <title>切线手柄（拖动调曲率 · Alt 折断为尖角 · Shift 45°）</title>
                </circle>
              </g>
            )}
            {a.out && showHandleFor(idx, "out") && (
              <g>
                <line
                  x1={a.x} y1={a.y}
                  x2={a.x + a.out[0]} y2={a.y + a.out[1]}
                  stroke="#61afef" strokeWidth={1.15 * inv} opacity={0.85}
                />
                <circle
                  cx={a.x + a.out[0]} cy={a.y + a.out[1]}
                  r={4 * inv}
                  fill="#171c25" stroke="#61afef" strokeWidth={1.6 * inv}
                  style={{ pointerEvents: "all", cursor: "grab" }}
                  onMouseDown={e => startHandleDrag(e, idx, "out")}
                >
                  <title>切线手柄（拖动调曲率 · Alt 折断为尖角 · Shift 45°）</title>
                </circle>
              </g>
            )}
          </g>
        ))}

        {/* 锚点节点（平滑 = 圆点，尖角 = 方点，选中 = 实心高亮） */}
        {localAnchors.map((a, idx) => {
          const selected = selAnchor === idx;
          const rNode = (selected ? 5 : 4.2) * inv;
          const isSmooth = smooth && a.mode === "smooth";
          const commonProps = {
            fill: selected ? "#3b82f6" : "#ffffff",
            stroke: selected ? "#ffffff" : "#3b82f6",
            strokeWidth: 1.8 * inv,
            style: { pointerEvents: "all" as const, cursor: "move" },
            onMouseDown: (e: React.MouseEvent) => startAnchorDrag(e, idx),
            onDoubleClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              e.preventDefault();
              if (!smooth) return;
              const next = toggleAnchorMode(anchors, idx, closed);
              setSelAnchor(idx);
              applyAndCommit(next, true);
            },
          };
          return isSmooth ? (
            <circle key={`a-${idx}`} cx={a.x} cy={a.y} r={rNode} {...commonProps}>
              <title>{`平滑锚点 ${idx + 1}（拖动移动 · 双击转尖角 · Delete 删除）`}</title>
            </circle>
          ) : (
            <rect
              key={`a-${idx}`}
              x={a.x - rNode} y={a.y - rNode}
              width={rNode * 2} height={rNode * 2}
              rx={1 * inv}
              {...commonProps}
            >
              <title>{`尖角锚点 ${idx + 1}（拖动移动 · 双击转平滑 · Delete 删除）`}</title>
            </rect>
          );
        })}
      </svg>
      {anchorHud && hudHost && createPortal(anchorHud, hudHost)}
    </>
  );
}
