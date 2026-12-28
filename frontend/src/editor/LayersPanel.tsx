import {
  ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Layers, Search, X, Blocks, Code, Eye, EyeOff, Group as GroupIcon,
  Star, Lock, LockOpen, Package, Pencil, Plus, Trash2, Ungroup as UngroupIcon,
} from "lucide-react";
import type React from "react";
import { useState, useEffect } from "react";
import { AssetPreview, savedAssets } from "./AssetPreview";
import { api } from "../api";
import type { CustomComponent, NodeBase, OverlayConfig, WidgetsMeta } from "../types";
import { buildLayerTree, subtreeOf } from "./groupTree";
import type { LayerNode } from "./groupTree";
import { layerName, widgetIcon, widgetLabel } from "./widgetRegistry";

export type RenameState = { path?: string; leaf?: number; v: string } | null;

const FALLBACK_ADD_TYPES = [
  "frame", "matrix", "meter", "stat", "value", "clock", "trend", "range", "segments", "progress", "gauge", "spark", "bars", "stackbar", "html",
  "icon", "image", "divider", "badge", "light", "dynicon", "table",
  "cards", "chips", "text", "panel",
];

export function LayersPanel({
  hover, onHover, close, width, draft, meta, selected, multi, selPrompt, grpEntered, closedGrp, setClosedGrp,
  renaming, setRenaming, commitRename, treeDragging, components, setComponents,
  addOpen, setAddOpen, addMenuRef, treeContRef, dndLineRef, treeJustDraggedRef,
  onStartResize, exitGroupLevel, selectWidget, selectSingle, selectPrompt, selectGroup,
  treeDragPending, openCtx, toggleVisible, toggleLocked, setVisibleOf, setLockedOf,
  removePrompt, ungroupMembers, addFree, insertComponent,
}: {
  hover: number | null;
  onHover: (i: number | null) => void;
  close: () => void;
  width: number;
  draft: OverlayConfig;
  meta: WidgetsMeta | null;
  selected: number | null;
  multi: number[];
  selPrompt: boolean;
  grpEntered: string;
  closedGrp: Set<string>;
  setClosedGrp: React.Dispatch<React.SetStateAction<Set<string>>>;
  renaming: RenameState;
  setRenaming: React.Dispatch<React.SetStateAction<RenameState>>;
  commitRename: () => void;
  treeDragging: { srcs: number[]; path?: string } | null;
  components: CustomComponent[];
  setComponents: React.Dispatch<React.SetStateAction<CustomComponent[]>>;
  addOpen: boolean;
  setAddOpen: React.Dispatch<React.SetStateAction<boolean>>;
  addMenuRef: React.RefObject<HTMLDivElement | null>;
  treeContRef: React.RefObject<HTMLDivElement | null>;
  dndLineRef: React.RefObject<HTMLDivElement | null>;
  treeJustDraggedRef: React.MutableRefObject<boolean>;
  onStartResize: (e: React.MouseEvent) => void;
  exitGroupLevel: () => void;
  selectWidget: (i: number, additive?: boolean) => void;
  selectSingle: (i: number) => void;
  selectPrompt: () => void;
  selectGroup: (members: number[], additive: boolean) => void;
  treeDragPending: (e: React.MouseEvent, srcs: number[], path?: string) => void;
  openCtx: (e: React.MouseEvent, kind: "widget" | "prompt", i: number, targets?: number[]) => void;
  toggleVisible: (i: number) => void;
  toggleLocked: (i: number) => void;
  setVisibleOf: (indices: number[], hide: boolean) => void;
  setLockedOf: (indices: number[], lock: boolean) => void;
  removePrompt: () => void;
  ungroupMembers: (members: number[]) => void;
  addFree: (type: string) => void;
  insertComponent: (c: CustomComponent) => void;
}) {
  const [favorites,setFavorites]=useState(()=>savedAssets("favorites"));
  const [shelf,setShelf]=useState("all");
  const [highlight,setHighlight]=useState("liquid");
  const [query, setQuery] = useState("");
  useEffect(() => { setQuery(""); }, [addOpen]);
  useEffect(() => {
    if (selected != null && !addOpen)
      treeContRef.current?.querySelector(`[data-leaf="${selected}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selected, addOpen, treeContRef]);
  useEffect(() => () => onHover(null), [onHover]);
  const q = query.trim().toLowerCase();
  const matches = (s:string) => s.toLowerCase().includes(q);
  const labelOf = (t: string) => widgetLabel(t, meta);
  const layerTree = buildLayerTree(draft.widgets);

  const addSections: { id: string; label: string; types: string[] }[] = meta?.categories?.length
    ? meta.categories
        .map(c => ({
          id: c.id,
          label: c.label,
          types: (meta.order ?? []).filter(t => (meta.widgets[t]?.category ?? "advanced") === c.id),
        }))
        .filter(s => s.types.length)
    : [{ id: "all", label: "全部部件", types: meta?.order?.length ? meta.order : FALLBACK_ADD_TYPES }];

  const paths = new Set<string>();
  const found = new Set<number>();
  draft.widgets.forEach((w,i) => {
    const segs = w.group?.split("/") ?? [];
    const groups = segs.map((_,k) => segs.slice(0,k+1).join("/"));
    groups.forEach(p => paths.add(p));
    if (!q || matches([layerName(w,labelOf), w.type, labelOf(w.type),
      ...groups.map(p => draft.groups?.[p]), JSON.stringify((w as {metrics?:unknown}).metrics), (w as {metric?:string}).metric].join(" "))) found.add(i);
  });
  const promptMatch = draft.prompt && matches(`命令行装饰 ${draft.prompt.user} ${draft.prompt.cmd}`);
  const catalog=shelf==="all" ? addSections : [{
    id:shelf,label:shelf==="favorites"?"收藏的部件":"最近使用",
    types:(shelf==="favorites"?favorites:savedAssets("recent")).filter(t=>!!meta?.widgets[t]),
  }];
  const sections = catalog.map(sec => ({...sec,
    types: sec.types.filter(t => matches([t,labelOf(t),sec.label,meta?.widgets[t]?.summary].join(" ")))
  })).filter(sec => sec.types.length);
  const custom = shelf!=="all"?[]:components.filter(c => matches(c.name));
  const renderLayerNode = (node: LayerNode, depth: number): React.ReactNode => {
    if (node.i !== undefined) {
      const i = node.i;
      const w = draft.widgets[i];
      const Icon = widgetIcon(w.type, meta);
      if (!found.has(i)) return null;
      const on = multi.includes(i);
      return (
        <div key={i}
          data-active={on} data-hover={hover === i}
          onMouseEnter={() => onHover(i)} onMouseLeave={() => onHover(null)}
          data-tree-row="leaf" data-leaf={i} data-depth={depth}
          className={`group flex h-11 cursor-default items-center gap-3 rounded-xl pr-1.5 text-[15px] transition-colors duration-150 ${
            on ? "bg-[#2a2a2e] text-foreground" : "text-default-500 hover:bg-white/[0.04] hover:text-foreground"} ${
            treeDragging?.srcs.includes(i) ? "opacity-40" : ""}`}
          style={{ paddingLeft: 12 + depth * 16 }}
          onMouseDown={e => {
            if (e.button !== 0 || (e.target as Element).closest("input")) return;
            treeJustDraggedRef.current = false;
            if (e.shiftKey || e.ctrlKey || e.metaKey) selectWidget(i, true);
            else selectSingle(i);
            if (!(w as NodeBase).locked) treeDragPending(e, [i]);
          }}
          onContextMenu={e => openCtx(e, "widget", i, [i])}>
          <Icon size={17} strokeWidth={1.8} className={`shrink-0 ${w.visible === false ? "opacity-30" : "opacity-70"}`} />
          {renaming?.leaf === i ? (
            <input autoFocus value={renaming.v}
              onChange={e => setRenaming({ leaf: i, v: e.target.value })}
              onKeyDown={e => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") setRenaming(null);
              }}
              onBlur={commitRename}
              className="min-w-0 flex-1 select-text rounded-md bg-black/30 px-1.5 py-0.5 text-[13px] text-foreground outline-none"
              placeholder={
                w.type === "stat" || w.type === "gauge" || w.type === "light"
                  ? "名字（画布也显示它）" : "名字（仅图层显示名，不画画布）"} />
          ) : (
            <span className={`min-w-0 flex-1 truncate ${w.visible === false ? "opacity-40" : ""}`}
              title={layerName(w, labelOf)}
              onDoubleClick={() => {
                if (treeJustDraggedRef.current) return;
                const own = (w as { label?: string }).label;
                setRenaming({ leaf: i, v: typeof own === "string" ? own : "" });
              }}>
              {layerName(w, labelOf)}
            </span>
          )}
          <span className={`shrink-0 items-center gap-0.5 ${w.visible === false || (w as NodeBase).locked ? "flex" : "hidden group-hover:flex"}`}>
            <button type="button" title={w.visible === false ? "显示" : "隐藏（画布与叠加层都不画）"}
              className={`grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08] ${w.visible === false ? "text-warning" : "text-default-500"}`}
              onMouseDown={e => e.stopPropagation()} onClick={() => toggleVisible(i)}>
              {w.visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
            <button type="button" title={(w as NodeBase).locked ? "解锁" : "锁定（画布只读）"}
              className={`grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08] ${(w as NodeBase).locked ? "text-warning" : "text-default-500"}`}
              onMouseDown={e => e.stopPropagation()} onClick={() => toggleLocked(i)}>
              {(w as NodeBase).locked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
          </span>
        </div>
      );
    }
    const p = node.path!;
    const open = !!q || !closedGrp.has(p);
    const members = subtreeOf(draft.widgets, p);
    if (!members.some(i => found.has(i))) return null;
    const active = members.length > 0 && members.every(j => multi.includes(j));
    const anyVisible = members.some(j => (draft.widgets[j] as NodeBase).visible !== false);
    const allLocked = members.length > 0 && members.every(j => (draft.widgets[j] as NodeBase).locked);
    return (
      <div key={p}>
        <div
          data-active={active} data-tree-row="group" data-group={p} data-depth={depth}
          className={`group flex h-11 cursor-default items-center gap-1.5 rounded-xl pr-1.5 text-[15px] transition-colors duration-150 ${
            active ? "bg-[#2a2a2e] text-foreground" : "text-default-500 hover:bg-white/[0.04] hover:text-foreground"} ${
            treeDragging?.path === p ? "opacity-40" : ""}`}
          style={{ paddingLeft: 6 + depth * 16 }}
          title="点击选中整组 · 箭头展开/收起"
          onMouseDown={e => {
            if (e.button !== 0 || (e.target as Element).closest("input")) return;
            const additive = e.shiftKey || e.ctrlKey || e.metaKey;
            selectGroup(members, additive);
            if (!additive && !members.some(j => (draft.widgets[j] as NodeBase).locked)) {
              treeDragPending(e, members, p);
            }
          }}
          onContextMenu={e => openCtx(e, "widget", members[members.length - 1], members)}>
          <button type="button" title={open ? "收起" : "展开"}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08]"
            onMouseDown={e => e.stopPropagation()}
            onClick={() => setClosedGrp(s => {
              const n = new Set(s);
              if (n.has(p)) n.delete(p); else n.add(p);
              return n;
            })}>
            {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <GroupIcon size={16} strokeWidth={1.8} className="shrink-0 opacity-70" />
          {renaming?.path === p ? (
            <input autoFocus value={renaming.v}
              onChange={e => setRenaming({ path: p, v: e.target.value })}
              onKeyDown={e => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") setRenaming(null);
              }}
              onBlur={commitRename}
              className="min-w-0 flex-1 select-text rounded-md bg-black/30 px-1.5 py-0.5 text-[13px] text-foreground outline-none"
              placeholder="组名字（留空恢复默认）" />
          ) : (
            <span className="min-w-0 flex-1 truncate"
              title={`${draft.groups?.[p] ?? "小组"} · ${members.length} 项`}>
              {draft.groups?.[p] ?? "小组"} · {members.length} 项
            </span>
          )}
          <span className="hidden shrink-0 items-center group-hover:flex">
            <button type="button" title={anyVisible ? "整组隐藏" : "整组显示"}
              className="grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08]"
              onMouseDown={e => e.stopPropagation()} onClick={() => setVisibleOf(members, anyVisible)}>
              {anyVisible ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
            <button type="button" title={allLocked ? "整组解锁" : "整组锁定"}
              className="grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08]"
              onMouseDown={e => e.stopPropagation()} onClick={() => setLockedOf(members, !allLocked)}>
              {allLocked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
            <button type="button" title="重命名"
              className="grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08]"
              onMouseDown={e => e.stopPropagation()}
              onClick={() => setRenaming({ path: p, v: draft.groups?.[p] ?? "" })}>
              <Pencil size={13} />
            </button>
            <button type="button" title="解组外层（Ctrl+Shift+G）"
              className="grid size-6 cursor-pointer place-items-center rounded-lg hover:bg-white/[0.08]"
              onMouseDown={e => e.stopPropagation()}
              onClick={() => ungroupMembers(members)}>
              <UngroupIcon size={13} />
            </button>
          </span>
        </div>
        {open && node.kids?.map(k => renderLayerNode(k, depth + 1))}
      </div>
    );
  };

  return <aside className="studio-panel layer-panel" style={{width}}>
    <div className="panel-handle" title="调整面板宽度" onMouseDown={onStartResize}/>
    <div className="layer-tabs studio-line">
      <button className="studio-btn" aria-pressed={!addOpen} onClick={() => setAddOpen(false)}>
        <Layers/>图层 <small>{draft.widgets.length}</small>
      </button>
      <button className="studio-btn" aria-pressed={addOpen} onClick={() => setAddOpen(true)}><Blocks/>部件库</button>
      <button className="studio-btn mobile-close" title="关闭图层" onClick={close}><X/></button>
    </div>
    <div className="layer-search studio-line">
      <label><Search size={15}/><input type="search" placeholder={addOpen ? "搜索部件" : "搜索图层或指标"}
        value={query} onChange={e => setQuery(e.target.value)}/></label>
      {!addOpen && !!paths.size && <button className="studio-btn" disabled={!!q}
        title={closedGrp.size ? "全部展开" : "全部折叠"} onClick={() => setClosedGrp(closedGrp.size ? new Set() : paths)}>
        {closedGrp.size ? <ChevronsUpDown/> : <ChevronsDownUp/>}
      </button>}
    </div>
    {addOpen && <>
      <AssetPreview type={highlight} meta={meta}/>
      <div className="studio-line asset-tabs">
        {[["all","全部"],["favorites","收藏"],["recent","最近"]].map(([id,label])=>
          <button key={id} className="studio-btn" aria-pressed={shelf===id} onClick={()=>setShelf(id)}>{label}</button>)}
      </div>
    </>}
    {addOpen ? <div className="asset-browser" ref={addMenuRef}>
      <p className="studio-hint">单击添加，或拖到画布指定位置</p>
      {!!custom.length && <details open><summary>我的组件</summary>
        {custom.map(c => <div className="studio-line" key={c.id}>
          <button className="studio-btn flex-1 min-w-0" onClick={() => { setAddOpen(false); insertComponent(c); }}>
            <Package/><span className="truncate">{c.name}</span>
          </button>
          <button className="studio-btn" title="删除组件" onClick={async () => {
            if (!confirm(`删除组件「${c.name}」？`)) return;
            const rep = await api.removeComponent(c.id);
            if (rep.removed) setComponents(cs => cs.filter(x => x.id !== c.id));
          }}><Trash2/></button>
        </div>)}
      </details>}
      {sections.map(sec => <details key={sec.id} open>
        <summary>{sec.label}<small>{sec.types.length}</small></summary>
        <div className="asset-grid">{sec.types.map(t => {
          const Icon = widgetIcon(t,meta);
          return <div key={t} className="asset-item" onMouseEnter={()=>setHighlight(t)} onFocus={()=>setHighlight(t)}>
            <button draggable data-asset={t} title={meta?.widgets[t]?.summary || labelOf(t)}
            onClick={() => addFree(t)}
            onDragStart={e => { e.dataTransfer.setData("application/x-now-widget",t); e.dataTransfer.effectAllowed = "copy"; }}>
            <Icon size={23} strokeWidth={1.65}/>{labelOf(t)}
          </button>
          <button className="asset-favorite" title={favorites.includes(t)?"取消收藏":"收藏部件"} aria-pressed={favorites.includes(t)}
            onClick={()=>{
              const next=favorites.includes(t)?favorites.filter(k=>k!==t):[t,...favorites];
              setFavorites(next);localStorage.setItem("studio.favorites",JSON.stringify(next));
            }}><Star size={13}/></button>
          </div>;
        })}</div>
      </details>)}
      {!custom.length && !sections.length && <p className="studio-hint">没有匹配的部件</p>}
    </div> : <>
      {grpEntered && <button className="studio-btn" onClick={exitGroupLevel}>
        退出 {draft.groups?.[grpEntered] ?? "当前组"} <X/>
      </button>}
      <div ref={treeContRef} className="layer-tree relative select-none">
        {!found.size && !promptMatch && <p className="studio-hint">{q ? "没有匹配的图层" : "从部件库添加第一层"}</p>}
        {layerTree.map(node => renderLayerNode(node, 0))}
        {promptMatch && <div data-tree-row="prompt" data-active={selPrompt} className="group flex items-center px-3"
          onMouseDown={e => { if (e.button === 0) selectPrompt(); }} onContextMenu={e => openCtx(e,"prompt",-1)}>
          <Code size={15}/><span className="truncate flex-1">命令行装饰</span>
          <button title="删除命令行" className="hidden group-hover:block" onMouseDown={e=>e.stopPropagation()} onClick={removePrompt}><Trash2 size={14}/></button>
        </div>}
        <div ref={dndLineRef} className="tree-dnd-line"/>
      </div>
      <div className="layer-foot"><button className="studio-btn" onClick={() => setAddOpen(true)}><Plus/>添加部件</button></div>
    </>}
  </aside>;
}
