import type React from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { OverlayConfig } from "../types";
import { gridStepFor, MAX_ZOOM, MIN_ZOOM } from "./geometry";
import type { Rect } from "./geometry";

/** 预览 iframe 通信协议 + 画布视口缩放与自适应网格步长。
 * 封装 hwobs-preview（含 G2 预览网格）/ hwobs-ready / hwobs-rects 握手，
 * 以及适应视口、Ctrl+滚轮指针锚点缩放。 */
export function usePreviewBridge({
  draft,
  draftRef,
  metaRef,
  simulation,
  ready,
  gridOn,
  propsOpen,
  layersOpen,
  frameRef,
  wrapRef,
  canvasBoxRef,
  isBusyRef,
  pendingRectsRef,
  setRects,
  setPromptRect,
}: {
  draft: OverlayConfig | null;
  simulation: import("../types").Simulation|null;
  draftRef: React.RefObject<OverlayConfig | null>;
  metaRef?: React.RefObject<import("../types").WidgetsMeta | null>;
  ready: boolean;
  gridOn: boolean;
  propsOpen: boolean;
  layersOpen: boolean;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  wrapRef: React.RefObject<HTMLDivElement | null>;
  canvasBoxRef: React.RefObject<HTMLDivElement | null>;
  isBusyRef: React.RefObject<() => boolean>;
  pendingRectsRef: React.MutableRefObject<{ rects: (Rect | null)[]; prompt: Rect | null } | null>;
  setRects: React.Dispatch<React.SetStateAction<(Rect | null)[]>>;
  setPromptRect: React.Dispatch<React.SetStateAction<Rect | null>>;
}) {
  const [clipping,setClipping]=useState("");
  const [pvScale, setPvScale] = useState(0.45);
  const [zoom, setManual] = useState<number | null>(null);
  const [reset, recenter] = useState(0);
  const [gridStep, setGridStep] = useState(50);

  const scaleRef = useRef(pvScale);
  const gridRef = useRef(gridOn);
  const gridStepRef = useRef(gridStep);
  const zoomAnchorRef = useRef<{ sx: number; sy: number; u: number; v: number } | null>(null);

  scaleRef.current = pvScale;
  gridRef.current = gridOn;
  gridStepRef.current = gridStep;

  const simulationRef = useRef(simulation);
  simulationRef.current = simulation;
  useEffect(()=>{
    frameRef.current?.contentWindow?.postMessage({type:"hwobs-preview",simulation},location.origin);
  },[frameRef,simulation]);

  const pushPreview = useCallback(() => {
    frameRef.current?.contentWindow?.postMessage(
      {
        type: "hwobs-preview",
        layout: draft, simulation:simulationRef.current,
        themes: metaRef?.current?.themes,
        grid: { on: gridRef.current, step: gridStepRef.current, scale: scaleRef.current },
      },
      location.origin,
    );
  }, [draft, frameRef, metaRef]);

  useEffect(() => { pushPreview(); }, [pushPreview]);

  // G2：网格由预览文档内部在所有部件之下渲染（body.grid-on::before），参数独立推送不触发重建
  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage(
      { type: "hwobs-preview", grid: { on: gridOn, step: gridStep, scale: pvScale } },
      location.origin,
    );
  }, [frameRef, gridOn, gridStep, pvScale]);

  const pushRef = useRef(pushPreview);
  pushRef.current = pushPreview;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frameRef.current?.contentWindow) return;
      const d = e.data as { type?: string; clipped?:number[]; rects?: (Rect | null)[]; prompt?: Rect | null };
      if (d?.type === "hwobs-diagnostics" && Array.isArray(d.clipped)) {
        setClipping(d.clipped.length?"第 "+d.clipped.join("、")+" 个部件可能超出边界，请检查位置或读数宽度。":"");
        return;
      }
      if (d?.type === "hwobs-ready") { pushRef.current(); return; }
      if (d?.type === "hwobs-rects" && Array.isArray(d.rects)) {
        if (isBusyRef.current()) {
          pendingRectsRef.current = { rects: d.rects, prompt: d.prompt ?? null };
          return;
        }
        setRects(d.rects);
        setPromptRect(d.prompt ?? null);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [frameRef, isBusyRef, pendingRectsRef, setRects, setPromptRect]);

  const center = useCallback(() => {
    const view = wrapRef.current, box = canvasBoxRef.current;
    if (!view || !box) return;
    const r = box.getBoundingClientRect(), v = view.getBoundingClientRect();
    view.scrollLeft += r.left + r.width / 2 - v.left - v.width / 2;
    view.scrollTop += r.top + r.height / 2 - v.top - v.height / 2 + 16;
  }, [wrapRef, canvasBoxRef]);

  useLayoutEffect(() => {
    const view = wrapRef.current;
    if (!view || zoom !== null) return;
    const fit = () => {
      const c = draftRef.current?.canvas;
      if (!c || !c.w || !c.h) return;
      const ratio = Math.min((view.clientWidth - 74) / c.w, (view.clientHeight - 178) / c.h);
      setPvScale(Math.max(MIN_ZOOM, Math.min(1, ratio)));
      center();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(view);
    fit();
    return () => ro.disconnect();
  }, [ready, draft?.canvas.w, draft?.canvas.h, zoom, reset, propsOpen, layersOpen, wrapRef, draftRef, center]);

  const setZoom = useCallback((value: number | null, target?: {x:number; y:number}) => {
    const view = wrapRef.current, box = canvasBoxRef.current;
    if (value === null) {
      zoomAnchorRef.current = null;
      setManual(null);
    } else if (view && box) {
      const v = view.getBoundingClientRect(), r = box.getBoundingClientRect();
      const sx = v.left + v.width / 2, sy = v.top + v.height / 2 - 16;
      zoomAnchorRef.current = {
        sx, sy, u: target?.x ?? (sx - r.left) / scaleRef.current,
        v: target?.y ?? (sy - r.top) / scaleRef.current,
      };
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
      setManual(z);
      setPvScale(z);
    }
    recenter(n => n + 1);
  }, [wrapRef, canvasBoxRef]);

  const zoomAtPoint = useCallback((clientX: number, clientY: number, factor: number) => {
    const box = canvasBoxRef.current;
    const s0 = scaleRef.current;
    const s1 = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, s0 * factor));
    if (!box || s1 === s0) return;
    const rect = box.getBoundingClientRect();
    zoomAnchorRef.current = {
      sx: clientX, sy: clientY,
      u: (clientX - rect.left) / s0, v: (clientY - rect.top) / s0,
    };
    setPvScale(s1);
    setManual(s1);
  }, [canvasBoxRef]);

  useLayoutEffect(() => {
    if (zoom === null) { center(); return; }
    const a = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const el = wrapRef.current, box = canvasBoxRef.current;
    if (!a || !el || !box) return;
    const r = box.getBoundingClientRect();
    el.scrollLeft += r.left + a.u * pvScale - a.sx;
    el.scrollTop += r.top + a.v * pvScale - a.sy;
  }, [pvScale, zoom, reset, wrapRef, canvasBoxRef, center]);

  useEffect(() => {
    const W = draft?.canvas.w, H = draft?.canvas.h;
    if (!W || !H) return;
    setGridStep(gridStepFor(W, pvScale));
  }, [draft?.canvas.w, draft?.canvas.h, pvScale]);

  useEffect(() => {
    if (!ready) return;
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAtPoint(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0022));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [ready, wrapRef, zoomAtPoint]);

  return {
    pvScale, zoom, setZoom, gridStep, clipping,
    scaleRef, gridRef, gridStepRef,
    pushPreview,
  };
}
