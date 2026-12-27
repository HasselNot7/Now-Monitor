import { useEffect, useRef, useState } from "react";
import { ExternalLink, Maximize, Minimize, MonitorPlay, PictureInPicture2, Link2, Scan } from "lucide-react";
import { frameUrl, overlayUrl } from "../api";
import type { Shared } from "../shared";
import { LivePreview } from "../widgets";
import CopyButton from "./CopyButton";

export function SourceAddress() {
  return <div className="source-address">
    <Link2 size={16}/><code>{overlayUrl}</code>
    <CopyButton copyContent={overlayUrl} label="复制浏览器源 URL"/>
  </div>;
}

export default function PublishedPreview({shared}: {shared: Shared}) {
  const { check, goto } = shared;
  const [pin, setPin] = useState(false);
  const [full, setFull] = useState(false);
  const [scale, setScale] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const w = check?.canvas_w || 1920, h = check?.canvas_h || 200;
  useEffect(() => {
    const ro = new ResizeObserver(([{contentRect: r}]) => setScale(Math.min(1, r.width / w, r.height / h)));
    ro.observe(view.current!);
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("keydown", escape);
    return () => { ro.disconnect(); document.removeEventListener("keydown", escape); };
  }, [w, h]);
  return <>
    <section className={`surface preview ${full ? "expanded" : ""}`}>
      <header className="section-head">
        <h2><MonitorPlay size={19}/>叠加层预览</h2>
        {check && <span className="resolution"><Scan size={14}/>{w} × {h}</span>}
        <div className="tools">
          <button title="悬浮预览" aria-pressed={pin} onClick={() => setPin(!pin)}><PictureInPicture2 size={17}/></button>
          <a title="新窗口打开" href={overlayUrl} target="_blank" rel="noreferrer"><ExternalLink size={16}/></a>
          <button title={full ? "退出全屏" : "放大预览"} onClick={() => setFull(!full)}>
            {full ? <Minimize size={17}/> : <Maximize size={16}/>}
          </button>
        </div>
      </header>
      <div className="stage" ref={view}>
        {check && scale > 0 && <div style={{width: w * scale, height: h * scale}}>
          <iframe title="已发布版式" src={frameUrl} scrolling="no"
            style={{width:w, height:h, transform:`scale(${scale})`, transformOrigin:"0 0"}}/>
        </div>}
      </div>
      <footer>
        <span>OBS 浏览器源</span><SourceAddress/>
        {check && <button className="text-link" onClick={() => goto("editor")}>
          {check.widgets ? `${check.widgets} 个部件` : "空白画布 · 去添加部件"}
        </button>}
      </footer>
    </section>
    {pin && <LivePreview url={frameUrl} canvasW={w} canvasH={h} onClose={() => setPin(false)}/>}
  </>;
}
