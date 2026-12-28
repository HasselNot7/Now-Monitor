import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Box, CheckCircle2, ChevronDown, CircleAlert, Eye, Focus, Grid3X3,
  Hand, History, Keyboard, LayoutTemplate, Magnet, Maximize, Minus, MousePointer2,
  PanelLeft, PanelRight, PenTool, Plus, Redo2, Scan, Send, Trash2, Undo2, Ungroup, X,
} from "lucide-react";
import { SimulationPanel, type SimulationProps } from "./StudioControls";
import { AccentPicker } from "../components/AccentPicker";
import { BrandMark } from "../components/BrandMark";
import { ProfileSwitcher } from "../widgets";
import { zoomStep } from "./geometry";

function usePopup() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !(e.target as Element).closest('[role="dialog"]')) setOpen(false);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", key); };
  }, [open]);
  return { ref, open, setOpen };
}

export function EditorToolbar(p: SimulationProps & {
  isolated?: boolean; dirty: boolean; saving: boolean; conflict: boolean; preview: boolean; classicCount: number;
  canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void; save: () => void;
  discard: () => void; revert: () => void; explode: () => void; templates: () => void;
  library: () => void; togglePreview: () => void; refresh: () => void;
}) {
  const menu = usePopup();
  const act = (fn: () => void) => () => { menu.setOpen(false); fn(); };
  return <header className="studio-head">
    <div className="studio-line">
      <Link to="/status" title="返回状态总览" aria-label="返回状态总览" className="studio-home">
        <ArrowLeft size={16}/><BrandMark/>
      </Link>
      <div className="relative" ref={menu.ref}>
        <button className="studio-btn doc-title" aria-expanded={menu.open} onClick={() => menu.setOpen(!menu.open)}>
          {p.isolated?"试用工作区":"版式编辑器"} <ChevronDown size={14}/>
        </button>
        {menu.open && <div className="studio-pop doc-pop">
          {p.isolated && <p className="studio-hint p-2">这里的版式和指标独立保存。可通过模板库导出到正式工作区。</p>}
          <ProfileSwitcher onPublished={p.refresh}/>
          <hr/>
          {p.classicCount > 0 && <button onClick={act(p.explode)}><Ungroup/>拆解经典部件（{p.classicCount}）</button>}
          <button disabled={p.saving} onClick={act(p.revert)}><History/>还原上一版</button>
          <button disabled={!p.dirty || p.saving} onClick={act(p.discard)}><Trash2/>放弃草稿</button>
        </div>}
      </div>
      <span className="doc-state" data-dirty={p.dirty}>{p.dirty ? "待发布" : "已发布"}</span>
    </div>
    {!p.preview && <div className="studio-line main-tools">
      <button className="studio-btn" title="撤销 Ctrl+Z" disabled={!p.canUndo} onClick={p.undo}><Undo2/></button>
      <button className="studio-btn" title="重做 Ctrl+Shift+Z" disabled={!p.canRedo} onClick={p.redo}><Redo2/></button>
      <i/>
      <button className="studio-btn" title="添加部件" onClick={p.library}><Box/><span>添加部件</span></button>
      <button className="studio-btn" title="模板库" onClick={p.templates}><LayoutTemplate/><span>模板库</span></button>
    </div>}
    <div className="studio-line head-end">
      <SimulationPanel simulation={p.simulation} setSimulation={p.setSimulation} metrics={p.metrics}/>
      <AccentPicker compact/>
      <button className="studio-btn subtle" title={p.preview ? "退出预览 Esc" : "预览草稿 P"} onClick={p.togglePreview}>
        {p.preview ? <><X/>退出预览</> : <><Eye/><span>预览</span></>}
      </button>
      <button className="studio-btn publish" disabled={!p.dirty || p.saving || p.conflict} title="保存并发布 Ctrl+S" onClick={p.save}>
        <Send/><span>{p.saving ? "发布中…" : "保存并发布"}</span>
      </button>
    </div>
  </header>;
}

export function CanvasTools(p: {
  scale: number; zoom: (v: number | null) => void; grid: boolean; snap: boolean; step: number;
  hand: boolean; setHand: (v: boolean) => void; drawing: boolean; setDrawing: (v: boolean) => void;
  toggleGrid: () => void; toggleSnap: () => void;
  showLayers: boolean; showProps: boolean; toggleLayers: () => void; toggleProps: () => void;
  focus: boolean; toggleFocus: () => void; hasSelection: boolean; zoomSelection: () => void;
}) {
  const menu = usePopup();
  return <>
    <div className="canvas-corners">
      <button className="studio-btn" onClick={p.toggleLayers} aria-expanded={p.showLayers} title="图层面板"><PanelLeft/></button>
      <button className="studio-btn" onClick={p.toggleProps} aria-expanded={p.showProps} title="属性面板"><PanelRight/></button>
    </div>
    <div className="canvas-dock studio-line">
      <button className="studio-btn tool" aria-pressed={!p.hand && !p.drawing} onClick={() => { p.setHand(false); p.setDrawing(false); }} title="选择 V"><MousePointer2/></button>
      <button className="studio-btn tool" aria-pressed={p.hand && !p.drawing} onClick={() => { p.setDrawing(false); p.setHand(true); }} title="平移 H 或按住空格"><Hand/></button>
      <button className="studio-btn tool" aria-pressed={p.drawing} onClick={() => { p.setHand(false); p.setDrawing(!p.drawing); }} title="钢笔曲线工具 C（单击尖角 · 按住拖拽拉贝塞尔手柄 · 点击起点闭合）"><PenTool/></button>
      <i/>
      <button className="studio-btn" aria-pressed={p.snap} title="智能吸附" onClick={p.toggleSnap}><Magnet/></button>
      <button className="studio-btn" aria-pressed={p.grid} title={`显示网格 · ${p.step} px`} onClick={p.toggleGrid}><Grid3X3/></button>
      <i/>
      <button className="studio-btn zoom-step" title="缩小" onClick={() => p.zoom(zoomStep(p.scale,-1))}><Minus/></button>
      <div className="relative" ref={menu.ref}>
        <button className="studio-btn zoom-value" title="缩放比例" onClick={() => menu.setOpen(!menu.open)}>
          {Math.round(p.scale * 100)}%<ChevronDown/>
        </button>
        {menu.open && <div className="studio-pop zoom-pop" onClick={() => menu.setOpen(false)}>
          <button onClick={() => p.zoom(null)}>适应画布 <kbd>⇧ 1</kbd></button>
          <button disabled={!p.hasSelection} onClick={p.zoomSelection}>聚焦选区 <kbd>⇧ 2</kbd></button>
          {[0.5,1,1.5,2,3,4].map(z => <button key={z} onClick={() => p.zoom(z)}>{z*100}%</button>)}
        </div>}
      </div>
      <button className="studio-btn zoom-step" title="放大" onClick={() => p.zoom(zoomStep(p.scale,1))}><Plus/></button>
      <button className="studio-btn" title="适应画布 Shift+1" onClick={() => p.zoom(null)}><Scan/></button>
      {p.hasSelection && <button className="studio-btn" title="聚焦选区 Shift+2" onClick={p.zoomSelection}><Focus/></button>}
      <i className="wide-only"/>
      <button className="studio-btn wide-only" aria-pressed={p.focus} title="专注模式 F" onClick={p.toggleFocus}><Maximize/></button>
    </div>
  </>;
}

export function StudioStatus({ check, msg, count, prompt, focus }: {
  check: {errors: string[]; warnings: string[]} | null; msg: string; count: number; prompt: boolean;
  focus: () => void;
}) {
  const help = usePopup();
  const issues = usePopup();
  const notices = [...(check?.errors ?? []), ...(check?.warnings ?? [])];
  const ok = check && !notices.length && !msg.includes("无法");
  return <footer className="studio-line studio-status">
    <div className="relative" ref={issues.ref}>
      <button className="studio-btn" onClick={() => issues.setOpen(!issues.open)}>
        {ok ? <CheckCircle2 className="text-primary"/> : <CircleAlert className="text-warning"/>}
        {notices.length ? notices.length + " 条提示" : ok ? "校验通过" : "校验状态"}
      </button>
      {issues.open && <div className="studio-pop status-pop">
        {notices.length ? notices.map((n,i) => <p key={i}>{n}</p>) : msg || (ok ? "版式无错误或提醒" : "正在校验…")}
      </div>}
    </div>
    <i/>
    {count || prompt ? <button className="studio-btn" onClick={focus}><Focus/>{prompt ? "命令行" : `已选 ${count} 项`} · 聚焦</button> :
      <span className="status-tip">空格拖动画布　 Ctrl + 滚轮缩放</span>}
    <span className="ml-auto truncate" role="status">{msg && !["可保存","没有改动"].includes(msg) && msg}</span>
    <div className="relative" ref={help.ref}>
      <button className="studio-btn" onClick={() => help.setOpen(!help.open)} title="快捷键"><Keyboard/>快捷键</button>
      {help.open && <div className="studio-pop keys-pop">
        {[["选择 / 平移 / 曲线","V / H / C"],["专注 / 预览","F / P"],["适应画布","Shift 1"],["实际大小","Shift 0"],["聚焦选区","Shift 2"],
          ["全选可见部件","Ctrl A"],["多选","Shift + 单击"],["成组 / 解组","Ctrl G / Ctrl Shift G"],["进入 / 退出组","Enter / Esc"],
          ["复制 / 删除","Ctrl D / Delete"],["微调 1 / 10 px","方向键 / Shift + 方向键"],["撤销 / 重做","Ctrl Z / Ctrl Y"],["保存并发布","Ctrl S"]]
          .map(([key,v]) => <p key={key}>{key}<kbd>{v}</kbd></p>)}
      </div>}
    </div>
  </footer>;
}
