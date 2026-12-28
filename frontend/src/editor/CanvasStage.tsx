import { Frame } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type React from "react";
import type { CurveWidget, FreePos, NodeBase, OverlayConfig, StyledWidget, WidgetsMeta } from "../types";
import { useAccent } from "../components/AccentPicker";
import { CurveEditOverlay, CurvePenDrawOverlay } from "./CurveOverlay";
import type { CurveCommitGeom } from "./CurveOverlay";
import { Panorama } from "./Panorama";
import { HANDLES } from "./geometry";
import type { Rect } from "./geometry";
import { handleOk, heightEditable, stretchable, widgetLabel } from "./widgetRegistry";

const BACKEND = (import.meta.env.VITE_BACKEND as string | undefined) || "";

export function CanvasStage({
  children, preview, focus, zoom, hover, onHover, addFree,
  draft, meta, pvKey, pvScale, spaceDown, rects, promptRect, multi, selPrompt,
  drawing, onCancelDraw, onFinishCurve, onCurveBeginEdit, onCurveMutate,
  wrapRef, canvasBoxRef, frameRef, boxRefs, promptBoxRef, multiBoxRef,
  vgRef, hgRef, spaceGuideRef, dimRef, bandRef,
  pushPreview, onBgMouseDown, onDown, onPromptDown, onGroupResizeDown,
  enterGroupAt, openCtx,
}: {
  children?: React.ReactNode;
  preview: boolean;
  focus: boolean;
  zoom: (z:number|null,target?:{x:number;y:number}) => void;
  hover: number | null;
  onHover: (i: number | null) => void;
  addFree: (type: string, point: {x:number; y:number}) => void;
  draft: OverlayConfig;
  meta: WidgetsMeta | null;
  pvKey: number;
  pvScale: number;
  spaceDown: boolean;
  rects: (Rect | null)[];
  promptRect: Rect | null;
  multi: number[];
  selPrompt: boolean;
  drawing: boolean;
  onCancelDraw: () => void;
  onFinishCurve: (geom: CurveCommitGeom) => void;
  onCurveBeginEdit: () => void;
  onCurveMutate: () => void;
  wrapRef: React.RefObject<HTMLDivElement | null>;
  canvasBoxRef: React.RefObject<HTMLDivElement | null>;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  boxRefs: React.MutableRefObject<Map<number, HTMLDivElement>>;
  promptBoxRef: React.RefObject<HTMLDivElement | null>;
  multiBoxRef: React.RefObject<HTMLDivElement | null>;
  vgRef: React.RefObject<HTMLDivElement | null>;
  hgRef: React.RefObject<HTMLDivElement | null>;
  spaceGuideRef?: React.RefObject<HTMLDivElement | null>;
  dimRef: React.RefObject<HTMLDivElement | null>;
  bandRef: React.RefObject<HTMLDivElement | null>;
  pushPreview: () => void;
  onBgMouseDown: (e: React.MouseEvent) => void;
  onDown: (e: React.MouseEvent, i: number, mode: "move" | "resize" | "rotate", handle?: string) => void;
  onPromptDown: (e: React.MouseEvent) => void;
  onGroupResizeDown: (e: React.MouseEvent, handle: string) => void;
  enterGroupAt: (i: number) => void;
  openCtx: (e: React.MouseEvent, kind: "widget" | "prompt", i: number) => void;
}) {
  const [hudHost, setHudHost] = useState<HTMLDivElement | null>(null);

  return (
    <div className="stage-column">
      {!preview && !focus && draft.canvas.w >= draft.canvas.h*4 && (
        <Panorama draft={draft} rects={rects} view={wrapRef} box={canvasBoxRef} scale={pvScale} zoom={zoom}
          src={`${BACKEND}/?preview=1&t=${pvKey}`}/>
      )}
    <div className="canvas-stage relative min-w-0 flex-1 overflow-hidden">
      {!preview && <Rulers view={wrapRef} box={canvasBoxRef} scale={pvScale}/>}
      {!preview && (
        <div
          ref={setHudHost}
          className="pointer-events-none absolute inset-x-0 top-8 z-50 flex justify-center px-4"
        />
      )}
      {children}
      <div ref={wrapRef} className="stage-view" data-hand={spaceDown}
        onMouseDown={onBgMouseDown}>
        <div className="stage-plane">
          <div className="relative artboard" ref={canvasBoxRef}
            onDragOver={e => {
              if (preview || !e.dataTransfer.types.includes("application/x-now-widget")) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              e.currentTarget.classList.add("drop-here");
            }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove("drop-here"); }}
            onDrop={e => {
              e.currentTarget.classList.remove("drop-here");
              const t = e.dataTransfer.getData("application/x-now-widget");
              if (preview || !t || !meta?.order.includes(t)) return;
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              addFree(t, {x:(e.clientX-r.left)/pvScale, y:(e.clientY-r.top)/pvScale});
            }}
            style={{ width: draft.canvas.w * pvScale, height: draft.canvas.h * pvScale }}>
            {!preview && <div className="artboard-title"><Frame size={13}/>OBS 叠加层
              <span>{draft.canvas.w} × {draft.canvas.h}</span>
            </div>}
            <iframe
              key={pvKey}
              ref={frameRef}
              title="叠加层画布" scrolling="no"
              src={`${BACKEND}/?preview=1&t=${pvKey}`}
              onLoad={pushPreview}
              className="pointer-events-none absolute left-0 top-0 border-0"
              style={{
                width: draft.canvas.w, height: draft.canvas.h,
                transform: `scale(${pvScale})`, transformOrigin: "0 0",
              }}
            />
            {/* G2：网格由预览文档内部（body.grid-on::before）在所有部件之下渲染，不在此叠加 div。 */}
            <div ref={vgRef} className="pointer-events-none absolute inset-y-0 z-40 hidden w-px bg-primary" />
            <div ref={hgRef} className="pointer-events-none absolute inset-x-0 z-40 hidden h-px bg-primary" />
            <div ref={spaceGuideRef} className="pointer-events-none absolute inset-0 z-40" />
            <div ref={dimRef} className="pointer-events-none absolute z-40 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-medium leading-4 text-primary-foreground" />
            <div ref={bandRef} className="pointer-events-none fixed z-50 hidden border border-primary bg-primary/10" />

            {!preview && draft.widgets.map((w, i) => {
              const rawR = rects[i];
              if (!rawR || w.visible === false) return null;
              const fp = w as FreePos;
              const r: Rect = w.type === "curve"
                ? {
                  x: fp.x ?? rawR.x,
                  y: fp.y ?? rawR.y,
                  w: Math.max(20, fp.w ?? rawR.w),
                  h: Math.max(20, fp.h ?? rawR.h),
                }
                : rawR;
              const isSel = multi.includes(i);
              const stretch = stretchable(w.type, meta) && fp.w === undefined;
              const rot = (w as NodeBase).rotation;
              return (
                <div key={i}
                  ref={node => {
                    if (node) boxRefs.current.set(i, node);
                    else boxRefs.current.delete(i);
                  }}
                  className="stage-item"
                  data-active={isSel} data-hover={hover === i}
                  onMouseEnter={() => onHover(i)} onMouseLeave={() => onHover(null)}
                  style={{
                    left: r.x * pvScale, top: r.y * pvScale,
                    width: r.w * pvScale, height: r.h * pvScale,
                    zIndex: isSel ? draft.widgets.length + 2 : i + 1,
                    transform: rot ? `rotate(${rot}deg)` : undefined,
                    transformOrigin: "center",
                  }}
                  onMouseDown={e => onDown(e, i, "move")}
                  onDoubleClick={() => enterGroupAt(i)}
                  onContextMenu={e => openCtx(e, "widget", i)}>
                  {isSel && multi.length === 1 && (
                    <span
                      className="pointer-events-none absolute left-0 top-0 -translate-y-full truncate bg-primary px-1.5 py-0.5 text-[11px] leading-4 text-primary-foreground"
                      style={rot ? { transform: `translateY(-100%) rotate(${-rot}deg)`, transformOrigin: "0 100%" } : undefined}>
                      {widgetLabel(w.type, meta)}{stretch && " · 通栏"}
                    </span>
                  )}
                  {isSel && !spaceDown && multi.length <= 1 && !(w as NodeBase).locked
                    && HANDLES.filter(([h]) => handleOk(w, h, meta)
                      && (h.length === 1 || Math.min(r.w, r.h) * pvScale >= 22)).map(([h, csr, pos]) => (
                      <span key={h} title="拖拽调整大小（Shift 等比 · Alt 从中心）"
                        className="absolute z-10 size-2.5 rounded-sm border border-primary bg-white shadow-sm"
                        style={{ ...pos, cursor: csr }}
                        onMouseDown={e => onDown(e, i, "resize", h)} />
                    ))}
                  {isSel && !spaceDown && !drawing && multi.length <= 1 && !(w as NodeBase).locked && (
                    <span title="拖动旋转（Shift = 15° 一档）"
                      className="absolute z-10 size-3 -translate-x-1/2 rounded-full border border-primary bg-white shadow-sm"
                      style={{ left: "50%", top: -26, cursor: "grab" }}
                      onMouseDown={e => onDown(e, i, "rotate")} />
                  )}
                  {isSel && !spaceDown && !drawing && multi.length <= 1 && !(w as NodeBase).locked && w.type === "curve" && (
                    <CurveEditOverlay
                      widgetIndex={i}
                      widget={w as CurveWidget & NodeBase & StyledWidget}
                      rect={r}
                      canvasW={draft.canvas.w}
                      canvasH={draft.canvas.h}
                      pvScale={pvScale}
                      canvasBoxRef={canvasBoxRef}
                      frameRef={frameRef}
                      boxRef={boxRefs.current.get(i)}
                      hudHost={hudHost}
                      onBeginEdit={onCurveBeginEdit}
                      onCommit={onCurveMutate}
                    />
                  )}
                </div>
              );
            })}

            {!preview && drawing && !spaceDown && (
              <CurvePenDrawOverlay
                canvasW={draft.canvas.w}
                canvasH={draft.canvas.h}
                pvScale={pvScale}
                hudHost={hudHost}
                onCancel={onCancelDraw}
                onFinish={onFinishCurve}
              />
            )}

            {!preview && multi.length > 1 && (() => {
              const rs = multi.map(j => rects[j]).filter(Boolean) as Rect[];
              if (rs.length < 2) return null;
              const x1 = Math.min(...rs.map(r => r.x));
              const y1 = Math.min(...rs.map(r => r.y));
              const x2 = Math.max(...rs.map(r => r.x + r.w));
              const y2 = Math.max(...rs.map(r => r.y + r.h));
              const ns = multi.some(j => {
                const wt = draft.widgets[j]?.type;
                return heightEditable(wt, meta) || wt === "gauge";
              });
              return (
                <div ref={multiBoxRef}
                  className="pointer-events-none absolute border border-dashed border-primary"
                  style={{ left: x1 * pvScale, top: y1 * pvScale, width: (x2 - x1) * pvScale, height: (y2 - y1) * pvScale, zIndex: draft.widgets.length + 3 }}>
                  {!spaceDown && !multi.some(i => draft.widgets[i]?.locked) && HANDLES.filter(([h]) => h.length === 2 || h === "e" || h === "w" || ns).map(([h, csr, pos]) => (
                    <span key={h} title="整体缩放（Shift 等比 · Alt 从中心）"
                      className="pointer-events-auto absolute z-10 size-2.5 rounded-sm border border-primary bg-white shadow-sm"
                      style={{ ...pos, cursor: csr }}
                      onMouseDown={e => onGroupResizeDown(e, h)} />
                  ))}
                </div>
              );
            })()}

            {!preview && draft.prompt && promptRect && (
              <div ref={promptBoxRef}
                className="stage-item" data-active={selPrompt}
                style={{
                  left: promptRect.x * pvScale, top: promptRect.y * pvScale,
                  width: promptRect.w * pvScale, height: promptRect.h * pvScale,
                  zIndex: selPrompt ? draft.widgets.length + 2 : 0,
                }}
                onMouseDown={onPromptDown}
                onContextMenu={e => openCtx(e, "prompt", -1)}>
                {selPrompt && (
                  <span className="pointer-events-none absolute left-0 top-0 -translate-y-full truncate bg-primary px-1.5 py-0.5 text-[11px] leading-4 text-primary-foreground">
                    命令行装饰
                  </span>
                )}
              </div>
            )}

            {draft.widgets.some(w => w.visible !== false) && !rects.some(Boolean) && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-sm text-default-500">正在连接画布…</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
    </div>
  );
}

function Rulers({view, box, scale}: {
  view: React.RefObject<HTMLDivElement | null>;
  box: React.RefObject<HTMLDivElement | null>;
  scale: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const accent = useAccent();
  useLayoutEffect(() => {
    const el = view.current, art = box.current, ruler = ref.current;
    if (!el || !art || !ruler) return;
    const draw = () => {
      const v = el.getBoundingClientRect(), r = art.getBoundingClientRect();
      const dpi = devicePixelRatio || 1;
      ruler.width = Math.round(v.width * dpi);
      ruler.height = Math.round(v.height * dpi);
      const c = ruler.getContext("2d");
      if (!c) return;
      c.scale(dpi, dpi);
      c.font = '10px "Inter Variable", sans-serif';
      const step = [10,20,50,100,200,500,1000,2000].find(n => n * scale >= 60) ?? 2000;
      for (const vertical of [false,true]) {
        c.save();
        const start = vertical ? r.top-v.top : r.left-v.left;
        const length = vertical ? v.height : v.width;
        if (vertical) c.transform(0,1,1,0,0,0);
        c.fillStyle = "#15181f";
        c.fillRect(0,0,length,22);
        const unit = step * scale / 5;
        for (let i=Math.ceil((22-start)/unit); i*unit+start < length; i++) {
          const x = Math.round(start+i*unit), major = i%5 === 0;
          c.fillStyle = i===0 ? accent : major ? "#515865" : "#363c47";
          c.fillRect(x,major?13:18,1,major?9:4);
          if (!major) continue;
          c.save();
          c.fillStyle = i===0 ? accent : "#929bab";
          if (vertical) c.transform(1,0,0,-1,0,22);
          c.fillText(String(i*step/5),x+4,14);
          c.restore();
        }
        c.restore();
      }
    };
    const ro = new ResizeObserver(draw);
    ro.observe(el); ro.observe(art);
    el.addEventListener("scroll",draw);
    draw();
    return () => { ro.disconnect(); el.removeEventListener("scroll",draw); };
  }, [view,box,scale,accent]);
  return <canvas ref={ref} className="stage-rulers" aria-hidden="true"/>;
}
