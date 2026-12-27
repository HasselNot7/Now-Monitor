import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject, PointerEvent } from "react";
import { ChevronDown, PanelsTopLeft } from "lucide-react";
import type { OverlayConfig } from "../types";
import type { Rect } from "./geometry";

interface PanoramaProps {
  draft: OverlayConfig;
  view: RefObject<HTMLDivElement | null>;
  box: RefObject<HTMLDivElement | null>;
  rects: (Rect | null)[];
  scale: number;
  zoom: (size:number|null, target?:{x:number;y:number}) => void;
  src: string;
}

/** 超宽布局的全景条始终展示整张画布，拖动取景框只改变视口。 */
export function Panorama({draft, view, box, scale, zoom, src, rects}: PanoramaProps) {
  const [open,setOpen] = useState(() => localStorage.getItem("hwobs.panorama") !== "0");
  const [ratio,setRatio] = useState(0);
  const rail = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const offset = useRef<number | null>(null);
  const {w,h} = draft.canvas;
  // HTML 部件可能运行脚本，因此只画几何示意，避免执行两次。
  const schematic = draft.widgets.some(item => item.type === "html");
  const [visible,setVisible] = useState(() => window.innerWidth > 680 && window.innerHeight > 640);
  useEffect(() => {
    const media = matchMedia("(min-width:681px) and (min-height:641px)");
    const update = () => setVisible(media.matches);
    update();
    media.addEventListener("change",update);
    return () => media.removeEventListener("change",update);
  },[]);
  const sync = useCallback(() => {
    frame.current?.contentWindow?.postMessage({type:"hwobs-preview",layout:draft,grid:{on:false}},location.origin);
  },[draft]);
  useEffect(sync,[sync,open]);
  useLayoutEffect(() => {
    const el = view.current, art = box.current, line = rail.current, lens = area.current;
    if (!open || !el || !art || !line || !lens) return;
    const update = () => {
      const v = el.getBoundingClientRect(), r = art.getBoundingClientRect();
      setRatio(line.getBoundingClientRect().width / w);
      const width = Math.min(1,(v.width-22)/r.width);
      const left = Math.max(0,Math.min(1-width,(v.left+22-r.left)/r.width));
      lens.style.left = left*100+"%";
      lens.style.width = width*100+"%";
      lens.hidden = width >= 1;
    };
    const ro = new ResizeObserver(update);
    ro.observe(line); ro.observe(el); ro.observe(art);
    el.addEventListener("scroll",update);
    update();
    return () => { ro.disconnect(); el.removeEventListener("scroll",update); };
  },[visible,open,view,box,w,h,scale]);
  const pan = (e:PointerEvent<HTMLDivElement>) => {
    const el=view.current, art=box.current;
    if (!el || !art || offset.current===null) return;
    const r = art.getBoundingClientRect(), v=el.getBoundingClientRect();
    const railBox = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX-railBox.left-offset.current)/railBox.width;
    if (r.width <= v.width-22) {
      zoom(Math.max(1,1.6*scale),{x:w*x,y:h/2});
      return;
    }
    const left = Math.max(-14,Math.min(r.width-v.width+36,x*r.width-(v.width-22)/2));
    el.scrollLeft += r.left-v.left-22+left;
    el.scrollTop += r.top+r.height/2-v.top-v.height/2+16;
  };
  if (!visible) return null;
  return <div className="panorama">
    <div className="studio-line panorama-line">
      <button className="studio-btn" aria-expanded={open} onClick={()=>{
        localStorage.setItem("hwobs.panorama",open?"0":"1"); setOpen(!open);
      }}><PanelsTopLeft/>全景导航<ChevronDown/></button>
      <span>{w} × {h}</span>
      <span className="ml-auto">拖动取景框定位</span>
      <button className="studio-btn" onClick={()=>zoom(null)}>适应画布</button>
      <button className="studio-btn" aria-pressed={scale===1} onClick={()=>zoom(1)}>1 : 1</button>
    </div>
    {open && <div className="panorama-rail" ref={rail} style={{aspectRatio:w/h, width:"min(100%, " + (15*w/h) + "vh)"}}
      onPointerDown={e=>{
        if(e.button!==0) return;
        const lens = area.current!;
        const bounds = lens.getBoundingClientRect();
        offset.current = e.target===lens ? e.clientX-bounds.left-bounds.width/2 : 0;
        e.currentTarget.setPointerCapture(e.pointerId);
        pan(e);
      }} onPointerMove={pan} onLostPointerCapture={()=>{offset.current=null;}}>
      {schematic ? <svg viewBox={`0 0 ${w} ${h}`}>{rects.map((r,i)=>r && <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx="3" fill="var(--accent-ink)" opacity=".6"/>)}</svg>
        : <iframe ref={frame} src={src} tabIndex={-1} title="全景缩略图" scrolling="no" onLoad={sync}
          style={{width:w,height:h,transform:`scale(${ratio})`}}/>}
      <div className="panorama-lens" ref={area}/>
    </div>}
  </div>;
}
