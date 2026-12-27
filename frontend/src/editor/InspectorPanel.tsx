import {
  Frame, Copy, Eye, EyeOff, Lock, LockOpen, Package, Trash2, X, Terminal, AlignCenterHorizontal, AlignCenterVertical, AlignEndVertical, AlignLeft, AlignRight,
  AlignStartVertical, ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp,
  Group as GroupIcon, Ungroup as UngroupIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type {
  FreePos, Metric, NodeBase, OverlayConfig, WidgetsMeta,
} from "../types";
import { useState } from "react";
import type { Rect } from "./geometry";
import { CanvasFields, NumberField, PromptBar } from "./inspectors/CanvasInspector";
import { PropsEditor } from "./inspectors/PropsEditor";
import { StyleEditor } from "./inspectors/StyleEditor";
import {
  CUSTOM_INSPECTORS, showHFor, showWFor, stretchable, widgetLabel, widgetIcon,
} from "./widgetRegistry";

export type AlignMode = "left" | "cx" | "right" | "top" | "cy" | "bottom";

export function InspectorPanel({
  close, clearSel, width, draft, metrics, meta, selected, multi, selPrompt, promptRect,
  onStartResize, onDraftCommit, onChange,
  groupSel, ungroupSel, alignSel, duplicateWidget, duplicateWidgets,
  saveSelectionAsComponent, removeWidget, removeWidgets, removePrompt,
  moveLayer, toFront, toBack,
}: {
  width: number;
  draft: OverlayConfig;
  metrics: Metric[];
  meta: WidgetsMeta | null;
  close: () => void;
  clearSel: () => void;
  selected: number | null;
  multi: number[];
  selPrompt: boolean;
  promptRect: Rect | null;
  onStartResize: (e: React.MouseEvent) => void;
  onDraftCommit: () => void;
  onChange: () => void;
  groupSel: () => void;
  ungroupSel: () => void;
  alignSel: (mode: AlignMode) => void;
  duplicateWidget: (i: number) => void;
  duplicateWidgets: (indices: number[]) => void;
  saveSelectionAsComponent: () => void;
  removeWidget: (i: number) => void;
  removeWidgets: (indices: number[]) => void;
  removePrompt: () => void;
  moveLayer: (i: number, dir: 1 | -1) => void;
  toFront: (i: number) => void;
  toBack: (i: number) => void;
}) {
  const [tab,setTab] = useState<"design"|"style">("design");
  const w = selected == null ? null : draft.widgets[selected];
  const many = multi.length > 1;
  const prompt = selPrompt && draft.prompt;
  const title = many ? `已选 ${multi.length} 个部件` : w ? widgetLabel(w.type,meta) : prompt ? "命令行装饰" : "画布属性";
  const Icon = many ? GroupIcon : w ? widgetIcon(w.type,meta) : prompt ? Terminal : Frame;
  const align = <div className="align-row">
    {([
      ["left",AlignLeft,"左对齐"],["cx",AlignCenterHorizontal,"水平居中"],["right",AlignRight,"右对齐"],
      ["top",AlignStartVertical,"顶对齐"],["cy",AlignCenterVertical,"垂直居中"],["bottom",AlignEndVertical,"底对齐"],
    ] as [AlignMode,LucideIcon,string][]).map(([mode,Symbol,label]) =>
      <button className="studio-btn" title={label} key={mode} onClick={()=>alignSel(mode)}><Symbol/></button>)}
  </div>;
  const pad = draft.canvas.padding || [12,24];
  const schema = w && meta?.widgets[w.type];
  const custom = w && CUSTOM_INSPECTORS[w.type];
  const showStyle = !!schema?.style_schema?.length && !many;
  const styleActive = showStyle && tab === "style";
  const pos = w as FreePos & NodeBase;
  const number = (key:string,name:string,value?:number,min?:number) =>
    <NumberField key={key} name={name} label={name} value={value} min={min} change={v=>{
      Object.assign(pos,{ [key]:key === "rotation" ? ((v % 360) + 360) % 360 : v });
      onDraftCommit();
    }}/>;
  return <aside className="studio-panel inspector" style={{width}}>
    <div className="panel-handle" title="调整面板宽度" onMouseDown={onStartResize}/>
    <div className="ins-title studio-line">
      <Icon size={17}/><strong className="flex-1 truncate">{title}</strong>
      {(w || prompt) && <button className="studio-btn" title="返回画布属性" onClick={clearSel}><Frame/></button>}
      <button className="studio-btn mobile-close" title="关闭属性" onClick={close}><X/></button>
    </div>
    {showStyle && <div className="ins-tabs">
      <button className="studio-btn" aria-pressed={!styleActive} onClick={()=>setTab("design")}>属性</button>
      <button className="studio-btn" aria-pressed={styleActive} onClick={()=>setTab("style")}>外观</button>
    </div>}
    <div className="ins-scroll" key={title+"-"+selected+"-"+styleActive}>
      {w && !metrics.length && <p className="studio-hint">尚无指标，可在「自定义指标」中注册。</p>}
      {many ? <>
        <section className="ins-section">
          <h3>选区对齐</h3>{align}
          <div className="ins-grid">
            <button className="studio-btn subtle" onClick={groupSel}><GroupIcon/>成组</button>
            <button className="studio-btn subtle" disabled={!multi.some(i=>draft.widgets[i]?.group)} onClick={ungroupSel}><UngroupIcon/>解组</button>
          </div>
          <button className="studio-btn subtle" onClick={saveSelectionAsComponent}><Package/>存为组件</button>
        </section>
        <section className="ins-section">
          <div className="ins-grid">
            <button className="studio-btn subtle" onClick={()=>duplicateWidgets(multi)}><Copy/>复制选区</button>
            <button className="studio-btn danger" onClick={()=>removeWidgets(multi)}><Trash2/>删除选区</button>
          </div>
          <p className="studio-hint">按住 Shift 单击可增减选区。按 Enter 进入分组，按 Esc 返回上一级。</p>
        </section>
      </> : w && selected != null ? styleActive && schema?.style_schema ?
        <section className="ins-section"><StyleEditor w={w} schema={schema.style_schema} onChange={onChange}/></section> :
        <>
          <section className="ins-section">
            <h3>位置与尺寸
              <button className="studio-btn ml-auto" title={pos.visible===false?"显示":"隐藏"} onClick={()=>{
                if(pos.visible===false) delete pos.visible; else pos.visible=false;
                onDraftCommit();
              }}>{pos.visible===false?<EyeOff/>:<Eye/>}</button>
              <button className="studio-btn" title={pos.locked?"解锁":"锁定"} onClick={()=>{
                if(pos.locked) delete pos.locked; else pos.locked=true;
                onDraftCommit();
              }}>{pos.locked?<Lock/>:<LockOpen/>}</button>
            </h3>
            <fieldset disabled={!!pos.locked} className="ins-transform">
              {align}
              <div className="ins-grid">
                {number("x","X",pos.x)}{number("y","Y",pos.y)}
                {showWFor(w,meta) && number("w","W",pos.w,1)}
                {showHFor(w,meta) && number("h","H",pos.h,1)}
                {w.type === "progress" && w.orientation !== "v" && number("height","H",w.height ?? 10,1)}
                {number("rotation","旋转 °",pos.rotation ?? 0)}
                {stretchable(w.type,meta) && pos.w !== undefined &&
                  <button className="studio-btn subtle" onClick={()=>{delete pos.w;onDraftCommit();}}>拉伸至右缘</button>}
              </div>
              {promptRect && <details><summary>对齐命令行</summary><div className="studio-line">
                <button className="studio-btn subtle" onClick={()=>{pos.x=promptRect.x;onDraftCommit();}}>左缘</button>
                <button className="studio-btn subtle" onClick={()=>{pos.y=promptRect.y;onDraftCommit();}}>顶边</button>
                <button className="studio-btn subtle" onClick={()=>{pos.y=promptRect.y+promptRect.h+8;onDraftCommit();}}>移到下方</button>
              </div></details>}
            </fieldset>
            <div className="align-row">
              <button className="studio-btn" title="置顶" onClick={()=>toFront(selected)}><ArrowUpToLine/></button>
              <button className="studio-btn" title="上移一层" onClick={()=>moveLayer(selected,1)}><ChevronUp/></button>
              <button className="studio-btn" title="下移一层" onClick={()=>moveLayer(selected,-1)}><ChevronDown/></button>
              <button className="studio-btn" title="置底" onClick={()=>toBack(selected)}><ArrowDownToLine/></button>
              <button className="studio-btn" title="复制 Ctrl+D" onClick={()=>duplicateWidget(selected)}><Copy/></button>
              <button className="studio-btn danger" title="删除 Delete" onClick={()=>removeWidget(selected)}><Trash2/></button>
            </div>
          </section>
          {!!schema?.props_schema?.length && <section className="ins-section">
            <PropsEditor w={w} canvas={draft.canvas} schema={schema.props_schema} metrics={metrics} meta={meta} onChange={onChange}/>
          </section>}
          {custom && <section className="ins-section">{custom({w,metrics,meta,onChange,canvas:draft.canvas})}</section>}
        </> : prompt ? <section className="ins-section">
          <div className="ins-grid">
            <NumberField name="X" label="X" value={prompt.x ?? pad[1]} min={0} change={v=>{prompt.x=v;onDraftCommit();}}/>
            <NumberField name="Y" label="Y" value={prompt.y ?? pad[0]} min={0} change={v=>{prompt.y=v;onDraftCommit();}}/>
          </div>
          <button className="studio-btn subtle" onClick={()=>{delete prompt.x;delete prompt.y;onChange();}}>重置位置</button>
          <PromptBar draft={draft} onChange={()=>{if(!draft.prompt) clearSel();onChange();}} compact/>
          <button className="studio-btn danger" onClick={removePrompt}><Trash2/>删除命令行</button>
        </section> : <CanvasFields draft={draft} meta={meta} onChange={onChange}/>}
    </div>
  </aside>;
}
