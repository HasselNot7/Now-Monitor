import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CanvasStage } from "../editor/CanvasStage";
import { EditorContextMenu, type CtxMenu } from "../editor/EditorContextMenu";
import { TF } from "../editor/controls/FieldPrimitives";
import {
  buildExplodedCards, buildExplodedChips, createWidget,
} from "../editor/explode";
import { rotatedBounds } from "../editor/geometry";
import type { Rect } from "../editor/geometry";
import { selTargetsAt, tagDepth } from "../editor/groupTree";
import { InspectorPanel } from "../editor/InspectorPanel";
import type { AlignMode } from "../editor/InspectorPanel";
import { LayersPanel } from "../editor/LayersPanel";
import type { RenameState } from "../editor/LayersPanel";
import { TemplatePicker } from "../editor/TemplatePicker";
import "../editor/studio.css";
import { estHeight } from "../editor/widgetRegistry";
import { CanvasTools, StudioStatus, EditorToolbar } from "../editor/Toolbar";
import { useCanvasDrag } from "../editor/useCanvasDrag";
import { useEditorShortcuts } from "../editor/useEditorShortcuts";
import { useHistory } from "../editor/useHistory";
import { useLayoutPersistence } from "../editor/useLayoutPersistence";
import { savedAssets } from "../editor/AssetPreview";
import { usePreviewBridge } from "../editor/usePreviewBridge";
import { useResizableWidth } from "../editor/useResizableWidth";
import { useTreeDnd } from "../editor/useTreeDnd";
import { toast } from "../lib/toast";
import type { Shared } from "../shared";
import type {
  CustomComponent, FreePos, GroupedWidget, NodeBase,
  OverlayConfig, Widget, WidgetsMeta,
} from "../types";
import { Btn, Hint, SubTitle } from "../ui";

const PANEL_KEY = "hwobs.freePanel";
const PROPS_W_KEY = "hwobs.studioPropsW";
const LAYERS_W_KEY = "hwobs.studioLayersW";

/** 版式编辑：Figma 式自由画布编辑器编排壳。
 * 职责拆分为纯函数（geometry / groupTree / explode / widgetRegistry）、
 * 交互 Hook（useHistory / useLayoutPersistence / useEditorShortcuts / usePreviewBridge /
 * useCanvasDrag / useTreeDnd / useResizableWidth）与独立面板（Toolbar / LayersPanel / CanvasStage / InspectorPanel）。 */
export default function EditorPage({ shared }: { shared: Shared }) {
  const { metrics } = shared;
  const [snapOn, setSnapOn] = useState(true);
  const [gridOn, setGridOn] = useState(true);
  const [propsOpen, setPropsOpen] = useState(() => window.innerWidth >= 960 && localStorage.getItem(PANEL_KEY) !== "0");
  const [layersOpen, setLayersOpen] = useState(() => window.innerWidth >= 960 && localStorage.getItem("hwobs.editorLayers") !== "0");
  const [closedGrp, setClosedGrp] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<RenameState>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [multi, setMulti] = useState<number[]>([]);
  const [selPrompt, setSelPrompt] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [components, setComponents] = useState<CustomComponent[]>([]);
  const [saveComp, setSaveComp] = useState<{ name: string; widgets: Widget[] } | null>(null);
  const [meta, setMeta] = useState<WidgetsMeta | null>(null);
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [focus, setFocus] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [hand, setHand] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const showLayers = layersOpen && !preview && !focus;
  const showProps = propsOpen && !preview && !focus;
  const [spaceDown, setSpaceDown] = useState(false);
  const [rects, setRects] = useState<(Rect | null)[]>([]);
  const [promptRect, setPromptRect] = useState<Rect | null>(null);
  const [grpEntered, setGrpEntered] = useState("");

  const { width: propsW, onStartResize: startPropsResize } = useResizableWidth(PROPS_W_KEY, 304, 280, 480, -1);
  const { width: layersW, onStartResize: startLayersResize } = useResizableWidth(LAYERS_W_KEY, 244, 208, 420, 1);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const closeCtx = useCallback(() => setCtxMenu(null), []);

  const pendingRectsRef = useRef<{ rects: (Rect | null)[]; prompt: Rect | null } | null>(null);
  const draftRef = useRef<OverlayConfig | null>(null);
  const metaRef = useRef<WidgetsMeta | null>(null);
  const rectsRef = useRef<(Rect | null)[]>([]);
  const promptRef = useRef<Rect | null>(null);
  const snapRef = useRef(true);
  const spaceRef = useRef(false);
  const multiRef = useRef<number[]>([]);
  const grpEnteredRef = useRef("");

  const enterGrp = useCallback((p: string) => {
    grpEnteredRef.current = p;
    setGrpEntered(p);
  }, []);

  metaRef.current = meta;
  rectsRef.current = rects;
  promptRef.current = promptRect;
  snapRef.current = snapOn;
  spaceRef.current = spaceDown || hand || preview;
  multiRef.current = multi;

  const isBusyRef = useRef<() => boolean>(() => false);
  const onChangeRef = useRef<() => void>(() => {});
  const setZoomRef = useRef<(v: number | null, target?: { x: number; y: number }) => void>(() => {});

  const {
    histRef, redoRef, lastPushRef, resetHistory, pushHistory, syncShadow, undoEdit, redoEdit,
  } = useHistory({
    draftRef,
    onRestore: useCallback((d: OverlayConfig) => {
      draftRef.current = d;
      setSelected(null);
      setMulti([]);
      setSelPrompt(false);
      enterGrp("");
      onChangeRef.current();
    }, [enterGrp]),
  });

  const onResetView = useCallback(() => {
    setSelected(null);
    setMulti([]);
    setSelPrompt(false);
    setRects([]);
    setPromptRect(null);
    setCtxMenu(null);
    enterGrp("");
  }, [enterGrp]);

  const onBeforeApplyPreset = useCallback(() => {
    setClosedGrp(new Set());
    setAddOpen(false); setHand(false); setRenaming(null); setHover(null);
    setRects([]); setPromptRect(null); pendingRectsRef.current = null;
    enterGrp(""); setZoomRef.current(null); setMulti([]);
    setSelected(null); setSelPrompt(false);
  }, [enterGrp]);

  const {
    draft, setDraft, saving, conflict, loadError, dirty, msg, check, pvKey,
    loadConfig, onChange, onDraftCommit, save, undoSaved, discardDraft, applyPreset,
  } = useLayoutPersistence({
    shared, draftRef, resetHistory, pushHistory, syncShadow, onResetView, onBeforeApplyPreset,
  });
  onChangeRef.current = onChange;

  useEffect(() => { api.widgetsMeta().then(setMeta).catch(() => {}); }, []);
  useEffect(() => { api.components().then(r => setComponents(r.components)).catch(() => {}); }, []);

  const [simulation, setSimulation] = useState<import("../types").Simulation | null>(null);
  const ready = !!draft && !!metrics;
  const {
    pvScale, zoom, setZoom, gridStep, clipping, scaleRef, gridRef, gridStepRef, pushPreview,
  } = usePreviewBridge({
    draft, draftRef, metaRef, ready, simulation, gridOn: gridOn && !preview, propsOpen: showProps, layersOpen: showLayers,
    frameRef, wrapRef, canvasBoxRef, isBusyRef, pendingRectsRef, setRects, setPromptRect,
  });
  setZoomRef.current = setZoom;

  const previousSize = useRef("");
  useEffect(() => {
    if (!draft) return;
    const size = [draft.canvas.w, draft.canvas.h].join("x");
    if (previousSize.current && previousSize.current !== size) setZoom(null);
    previousSize.current = size;
  }, [draft?.canvas.w, draft?.canvas.h, setZoom]);

  const initialView = useRef(false);
  useEffect(() => {
    const view = wrapRef.current;
    if (!ready || !draft || !view || initialView.current) return;
    initialView.current = true;
    const {w,h} = draft.canvas;
    if (w >= h*4 && w > view.clientWidth && view.clientHeight > h + 140 && window.innerWidth >= 960
      && localStorage.getItem("hwobs.panorama") !== "0") {
      setZoom(1,{x:view.clientWidth/2-38,y:h/2});
    }
  }, [ready, draft, setZoom]);

  const revealLayer = (i: number) => {
    const el = wrapRef.current, box = canvasBoxRef.current;
    const r = i < 0 ? promptRef.current : rectsRef.current[i];
    if (!el || !box || !r) return;
    const v = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    const l = b.left + r.x*pvScale, t = b.top + r.y*pvScale;
    if (l < v.left+22 || t < v.top+22 || l+r.w*pvScale > v.right || t+r.h*pvScale > v.bottom-68)
      setZoom(pvScale, {x:r.x+r.w/2,y:r.y+r.h/2});
  };

  const {
    treeDragRef, treeContRef, dndLineRef, treeJustDraggedRef,
    treeDragging, treeDragPending, cancelTreeDrag,
  } = useTreeDnd({
    draftRef, rectsRef, pendingRectsRef, grpEnteredRef,
    renaming, setRenaming, closedGrp, setClosedGrp,
    setRects, setSelected, setMulti, setDraft, enterGrp, pushHistory, onChange,
  });

  const {
    dragRef, boxRefs, promptBoxRef, multiBoxRef, vgRef, hgRef, spaceGuideRef, dimRef, bandRef,
    startPan, startBand, onDown, onPromptDown, onGroupResizeDown,
  } = useCanvasDrag({
    draft, draftRef, metaRef, rects, rectsRef, promptRect, promptRef,
    multi, multiRef, scaleRef, snapRef, gridRef, gridStepRef, spaceRef, grpEnteredRef,
    wrapRef, canvasBoxRef, frameRef, pendingRectsRef,
    setRects, setPromptRect, setSelected, setMulti, setSelPrompt, setDraft, pushHistory, onChange,
  });

  isBusyRef.current = () => Boolean(dragRef.current || treeDragRef.current);

  // --- 选择 / 增删 / 复制 / 成组 / 拆解 / 层级 / 对齐 ------------------------

  const clearSel = () => { setSelected(null); setSelPrompt(false); setMulti([]); };

  const selectWidget = (i: number, additive = false) => {
    setSelPrompt(false);
    if (additive) {
      const next = multi.includes(i) ? multi.filter(j => j !== i) : [...multi, i];
      setMulti(next);
      setSelected(next[next.length-1] ?? null);
      return;
    }
    const d = draftRef.current;
    const members = d ? selTargetsAt(d.widgets, i, grpEnteredRef.current) : [i];
    setMulti(members);
    setSelected(i);
  };

  const selectSingle = (i: number) => {
    setSelPrompt(false);
    setMulti([i]);
    setSelected(i);
  };

  const enterGroupAt = (i: number) => {
    const d = draftRef.current;
    const tag = d?.widgets[i]?.group;
    if (!d || !tag) return;
    const d0 = grpEnteredRef.current ? grpEnteredRef.current.split("/").length : 0;
    if (d0 >= tagDepth(tag)) return;
    enterGrp(tag.split("/").slice(0, d0 + 1).join("/"));
    const members = selTargetsAt(d.widgets, i, grpEnteredRef.current);
    setMulti(members);
    setSelected(i);
  };

  const addFree = async (type: string, point?: {x:number; y:number}) => {
    const d = draftRef.current;
    if (!d || !metrics) return;
    let available = metrics;
    const needsMetric = !["text","badge","clock","image","divider","panel","html","icon","timer","disks","frame","cores","ticker","curve"].includes(type);
    if (needsMetric && !available.some(m=>m.out)) {
      if (!confirm("此部件需要指标。注册内置指标集后添加？")) return;
      try {
        const result = await api.seedPresetMetrics();
        if (result.error) throw new Error(result.error);
        available = await shared.reloadMetrics();
        if (!available.some(m=>m.out)) throw new Error("没有可用的指标");
        if (d.widgets !== draftRef.current?.widgets) return;
      } catch (e) {
        toast.danger("无法添加部件", {description:String(e)}); return;
      }
    }
    const n = d.widgets.length;
    const w = createWidget(type, n, available, meta);
    const pos = w as FreePos;
    if (pos.w) pos.w = Math.min(pos.w, d.canvas.w);
    if (pos.h) pos.h = Math.min(pos.h, d.canvas.h);
    if (w.type === "gauge") w.size = Math.min(w.size ?? 120,d.canvas.w,d.canvas.h);
    const width = pos.w ?? (w.type === "gauge" ? w.size ?? 120
      : w.type === "icon" || w.type === "dynicon" || w.type === "light" ? w.size ?? 24 : 100);
    const height = estHeight(w);
    const view = wrapRef.current?.getBoundingClientRect(), box = canvasBoxRef.current?.getBoundingClientRect();
    const cx = point?.x ?? (view && box ? (view.left + view.width/2 - box.left)/pvScale : d.canvas.w/2);
    const cy = point?.y ?? (view && box ? (view.top + view.height/2 - 16 - box.top)/pvScale : d.canvas.h/2);
    const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.round(value)));
    pos.x = clamp(cx-width/2, d.canvas.w-width);
    pos.y = clamp(cy-height/2, d.canvas.h-height);
    if (!point) {
      const x = pos.x, y = pos.y;
      for (let k=1; k<=8 && d.widgets.some(v => (v as FreePos).x === pos.x && (v as FreePos).y === pos.y); k++) {
        pos.x = clamp(x+16*k, d.canvas.w-width);
        pos.y = clamp(y+16*k, d.canvas.h-height);
      }
    }
    pushHistory();
    d.widgets.push(w);
    localStorage.setItem("studio.recent",JSON.stringify([type,...savedAssets("recent").filter(t=>t!==type)].slice(0,12)));
    selectSingle(n);
    enterGrp("");
    setHand(false);
    if (window.innerWidth < 960) setLayersOpen(false);
    onChange();
  };

  const removeWidgets = (indices: number[]) => {
    const d = draftRef.current;
    if (!d || !indices.length) return;
    const free = indices.filter(j => !(d.widgets[j] as NodeBase)?.locked);
    if (!free.length) {
      toast.default("选中的部件已锁定，先在图层面板解锁", { timeout: 2000 });
      return;
    }
    pushHistory();
    [...free].sort((a, b) => b - a).forEach(j => d.widgets.splice(j, 1));
    const blocked = indices.length - free.length;
    if (blocked) toast.default(`${blocked} 个锁定部件已跳过删除`, { timeout: 2000 });
    clearSel();
    setDraft({ ...d });
    onChange();
  };
  const removeWidget = (i: number) => removeWidgets([i]);

  const duplicateWidgets = (indices: number[]) => {
    const d = draftRef.current;
    if (!d || !indices.length) return;
    pushHistory();
    const stamp = Date.now().toString(36);
    const newIdx: number[] = [];
    for (const i of [...indices].sort((a, b) => a - b)) {
      const src = d.widgets[i];
      if (!src) continue;
      const copy = JSON.parse(JSON.stringify(src)) as Widget & FreePos;
      copy.x = (copy.x ?? 0) + 24;
      copy.y = (copy.y ?? 0) + 16;
      if (copy.type === "cards") {
        copy.items = copy.items.map((c, k) => ({ ...c, key: `${c.key || "card"}_${stamp}_${k}` }));
      }
      if (copy.group) {
        const cut = copy.group.indexOf("/");
        copy.group = cut < 0
          ? `${copy.group}_${stamp}`
          : `${copy.group.slice(0, cut)}_${stamp}${copy.group.slice(cut)}`;
      }
      d.widgets.push(copy);
      newIdx.push(d.widgets.length - 1);
    }
    setDraft({ ...d });
    setSelected(newIdx[newIdx.length - 1]);
    setMulti(newIdx);
    onChange();
  };
  const duplicateWidget = (i: number) => duplicateWidgets([i]);

  const groupSel = () => {
    const d = draftRef.current;
    const sel = multiRef.current;
    if (!d || sel.length < 2) return;
    pushHistory();
    const gid = `g${Date.now().toString(36)}`;
    const selByTag = new Map<string, number>();
    const allByTag = new Map<string, number>();
    sel.forEach(i => {
      const t = d.widgets[i]?.group;
      if (t) selByTag.set(t, (selByTag.get(t) ?? 0) + 1);
    });
    d.widgets.forEach(w => {
      const t = w?.group;
      if (t) allByTag.set(t, (allByTag.get(t) ?? 0) + 1);
    });
    sel.forEach(i => {
      const w = d.widgets[i] as GroupedWidget;
      const t = w.group;
      w.group = t && allByTag.get(t) === selByTag.get(t) ? `${gid}/${t}` : gid;
    });
    enterGrp("");
    setDraft({ ...d });
    onChange();
  };

  const ungroupSel = (override?: number[]) => {
    const d = draftRef.current;
    const sel = override ?? multiRef.current;
    if (!d || !sel.length) return;
    pushHistory();
    sel.forEach(i => {
      const w = d.widgets[i] as GroupedWidget;
      if (!w.group) return;
      const cut = w.group.indexOf("/");
      if (cut < 0) delete w.group;
      else w.group = w.group.slice(cut + 1);
    });
    enterGrp("");
    setDraft({ ...d });
    onChange();
  };

  const explodeCards = (i: number, opts?: { batch?: boolean }): number => {
    const d = draftRef.current;
    const w = d?.widgets[i];
    if (!d || !w || w.type !== "cards") return 0;
    const r = rectsRef.current[i];
    if (!r) {
      if (!opts?.batch) toast.default("卡片几何还没回报，稍等一下再拆", { timeout: 2000 });
      return 0;
    }
    const res = buildExplodedCards(w, r);
    if (!res) {
      if (!opts?.batch) toast.default("这张卡片没有可拆的内容", { timeout: 2000 });
      return 0;
    }
    if (!opts?.batch) pushHistory();
    d.groups = { ...(d.groups ?? {}), [res.gid]: res.groupName };
    d.widgets.splice(i, 1, ...res.atoms);
    if (!opts?.batch) {
      clearSel();
      setDraft({ ...d });
      onChange();
      toast.success(`已拆成 ${res.atoms.length} 个原子件并成组`, { timeout: 2000 });
    }
    return res.atoms.length;
  };

  const explodeChips = (i: number, opts?: { batch?: boolean }): number => {
    const d = draftRef.current;
    const w = d?.widgets[i];
    if (!d || !w || w.type !== "chips") return 0;
    const r = rectsRef.current[i];
    if (!r) {
      if (!opts?.batch) toast.default("小指标行几何还没回报，稍等一下再拆", { timeout: 2000 });
      return 0;
    }
    const atom = buildExplodedChips(w, r);
    if (!atom) {
      if (!opts?.batch) toast.default("这行小指标没有可拆的内容", { timeout: 2000 });
      return 0;
    }
    if (!opts?.batch) pushHistory();
    d.widgets.splice(i, 1, atom);
    if (!opts?.batch) {
      clearSel();
      setDraft({ ...d });
      onChange();
      toast.success("已拆成 1 个数值组原子件", { timeout: 2000 });
    }
    return 1;
  };

  const explodeAllClassic = () => {
    const d = draftRef.current;
    if (!d) return;
    const idxs = d.widgets
      .map((w, i) => ((w.type === "cards" || w.type === "chips") && rectsRef.current[i]) ? i : -1)
      .filter(i => i >= 0).reverse();
    if (!idxs.length) {
      toast.default(d.widgets.some(w => w.type === "cards" || w.type === "chips")
        ? "经典部件的几何还没回报，稍等一下再拆" : "没有可拆解的经典部件", { timeout: 2500 });
      return;
    }
    pushHistory();
    let done = 0, skipped = 0;
    for (const i of idxs) {
      const w = d.widgets[i];
      const n = w?.type === "cards" ? explodeCards(i, { batch: true })
        : w?.type === "chips" ? explodeChips(i, { batch: true }) : 0;
      if (n > 0) done++; else skipped++;
    }
    clearSel();
    setDraft({ ...d });
    onChange();
    if (skipped) toast.default(`已拆解 ${done} 个，${skipped} 个没有可拆的内容`, { timeout: 3000 });
    else toast.success(`已拆解 ${done} 个经典部件`, { timeout: 2500 });
  };

  const saveSelectionAsComponent = () => {
    const d = draftRef.current;
    const sel = multiRef.current;
    if (!d || !sel.length) return;
    const xs = sel.map(i => (d.widgets[i] as FreePos).x ?? 0);
    const ys = sel.map(i => (d.widgets[i] as FreePos).y ?? 0);
    const x1 = Math.min(...xs), y1 = Math.min(...ys);
    const widgets = sel.map(i => {
      const copy = JSON.parse(JSON.stringify(d.widgets[i])) as Widget & FreePos;
      copy.x = (copy.x ?? 0) - x1;
      copy.y = (copy.y ?? 0) - y1;
      return copy as Widget;
    });
    setSaveComp({ name: "", widgets });
  };

  const commitSaveComponent = async () => {
    if (!saveComp) return;
    const rep = await api.addComponent({ name: saveComp.name, widgets: saveComp.widgets })
      .catch(() => ({saved:false, entry:undefined, errors:["无法连接服务"]}));
    if (!rep.saved) {
      toast.danger("保存失败", { description: (rep.errors || []).join("；"), timeout: 6000 });
      return;
    }
    const list = await api.components().catch(() => null);
    if (list) setComponents(list.components);
    setSaveComp(null);
    toast.success(`已存为组件「${rep.entry?.name}」`, {
      description: "「部件库 → 我的组件」随时取用", timeout: 2500,
    });
  };

  const insertComponent = (c: CustomComponent) => {
    const d = draftRef.current;
    if (!d || !c.widgets.length) return;
    if (c.widgets.some(w=>w.type === "html") && !confirm("组件包含自定义 HTML，请确认内容可信后再插入。")) return;
    const extentX = Math.max(...c.widgets.map(w => ((w as FreePos).x ?? 0) + ((w as FreePos).w ?? (w.type==="gauge" ? w.size ?? 120 : 100))));
    const extentY = Math.max(...c.widgets.map(w => ((w as FreePos).y ?? 0) + estHeight(w)));
    if (c.widgets.some(w => ((w as FreePos).x ?? 0) >= d.canvas.w || ((w as FreePos).y ?? 0) >= d.canvas.h)) {
      toast.danger("组件大于当前画布，请先增加画布尺寸"); return;
    }
    const v = wrapRef.current?.getBoundingClientRect(), b = canvasBoxRef.current?.getBoundingClientRect();
    const cx = v && b ? (v.left + v.width/2 - b.left)/pvScale : d.canvas.w/2;
    const cy = v && b ? (v.top + v.height/2 - 16 - b.top)/pvScale : d.canvas.h/2;
    const ox = Math.max(0,Math.min(d.canvas.w-extentX,Math.round(cx-extentX/2)));
    const oy = Math.max(0,Math.min(d.canvas.h-extentY,Math.round(cy-extentY/2)));
    pushHistory();
    const stamp = Date.now().toString(36);
    const segMap = new Map<string, string>();
    const copies = c.widgets.map(raw => {
      const copy = JSON.parse(JSON.stringify(raw)) as Widget & FreePos;
      if (copy.group) {
        const root = copy.group.split("/")[0];
        if (!segMap.has(root)) segMap.set(root, `${root}_${stamp}`);
        copy.group = copy.group.includes("/")
          ? `${segMap.get(root)}${copy.group.slice(copy.group.indexOf("/"))}`
          : segMap.get(root)!;
      }
      copy.x = (copy.x ?? 0) + ox;
      copy.y = (copy.y ?? 0) + oy;
      return copy;
    });
    enterGrp(""); setHand(false);
    d.widgets.push(...copies);
    const first = d.widgets.length - copies.length;
    setDraft({ ...d });
    setSelected(d.widgets.length - 1);
    setSelPrompt(false);
    setMulti(d.widgets.map((_, k) => k).slice(first));
    onChange();
    toast.success(`已插入组件「${c.name}」`, { timeout: 2000 });
  };

  const alignSel = (mode: AlignMode) => {
    const d = draftRef.current;
    if (!d || !multi.length) return;
    const parts = multi.map(i => ({
      i, w: d.widgets[i] as FreePos & NodeBase, r: rectsRef.current[i],
    })).filter(x => x.r && !x.w.locked);
    if (!parts.length || (multi.length > 1 && parts.length < 2)) return;
    if (mode==="spaceX" || mode==="spaceY") {
      const horizontal=mode==="spaceX";
      const axis=horizontal?"x":"y";
      const units=new Map<number,{indices:number[];start:number;end:number}>();
      const selected=new Set(multi);
      for(const {i,w,r} of parts) {
        const group=selTargetsAt(d.widgets,i,grpEnteredRef.current);
        if(group.some(j=>d.widgets[j].locked))continue;
        const key=group.every(j=>selected.has(j)) ? group[0] : i;
        const b=rotatedBounds(w,r!);
        const size=horizontal?b.vw:b.vh;
        const start=(horizontal?b.cx:b.cy)-size/2;
        const unit=units.get(key) || {indices:[],start,end:start+size};
        unit.indices.push(i);
        unit.start=Math.min(unit.start,start);
        unit.end=Math.max(unit.end,start+size);
        units.set(key,unit);
      }
      const sorted=[...units.values()].sort((a,b)=>a.start-b.start);
      if(sorted.length<3) {toast.default("请选中至少三个可移动的部件或分组");return;}
      const span=sorted[sorted.length-1].end-sorted[0].start;
      const gap=(span-sorted.reduce((n,u)=>n+u.end-u.start,0))/(sorted.length-1);
      if(gap<0) {toast.default("间距不足，请先拉开两端的部件");return;}
      const next=rectsRef.current.slice();
      let edge=sorted[0].end+gap;
      pushHistory();
      for(const unit of sorted.slice(1,-1)){
        const delta=Math.round(edge-unit.start);
        for(const j of unit.indices) {
          const pos=d.widgets[j] as FreePos;
          pos[axis]=(pos[axis]??0)+delta;
          next[j]={...next[j]!,[axis]:pos[axis]};
        }
        edge+=unit.end-unit.start+gap;
      }
      setRects(next);onChange();return;
    }
    const bs = parts.map(p => rotatedBounds(p.w, p.r!));
    const minX = multi.length === 1 ? 0 : Math.min(...bs.map(b => b.cx - b.vw / 2));
    const maxX = multi.length === 1 ? d.canvas.w : Math.max(...bs.map(b => b.cx + b.vw / 2));
    const minY = multi.length === 1 ? 0 : Math.min(...bs.map(b => b.cy - b.vh / 2));
    const maxY = multi.length === 1 ? d.canvas.h : Math.max(...bs.map(b => b.cy + b.vh / 2));
    pushHistory();
    const next = rectsRef.current.slice();
    for (let k = 0; k < parts.length; k++) {
      const { i, w, r } = parts[k];
      const b = bs[k];
      let cx = b.cx, cy = b.cy;
      if (mode === "left") cx = minX + b.vw / 2;
      if (mode === "right") cx = maxX - b.vw / 2;
      if (mode === "cx") cx = (minX + maxX) / 2;
      if (mode === "top") cy = minY + b.vh / 2;
      if (mode === "bottom") cy = maxY - b.vh / 2;
      if (mode === "cy") cy = (minY + maxY) / 2;
      w.x = Math.round(cx - r!.w / 2);
      w.y = Math.round(cy - r!.h / 2);
      next[i] = { x: w.x, y: w.y, w: r!.w, h: r!.h };
    }
    setDraft({ ...d });
    setRects(next);
    onChange();
  };

  const moveLayer = (i: number, dir: 1 | -1) => {
    const d = draftRef.current;
    if (!d) return;
    const j = i + dir;
    if (j < 0 || j >= d.widgets.length) return;
    pushHistory();
    [d.widgets[i], d.widgets[j]] = [d.widgets[j], d.widgets[i]];
    selectSingle(j);
    setDraft({ ...d });
    onChange();
  };

  const toFront = (i: number) => {
    const d = draftRef.current;
    if (!d) return;
    pushHistory();
    const [m] = d.widgets.splice(i, 1);
    d.widgets.push(m);
    selectSingle(d.widgets.length - 1);
    setDraft({ ...d });
    onChange();
  };

  const toBack = (i: number) => {
    const d = draftRef.current;
    if (!d) return;
    pushHistory();
    const [m] = d.widgets.splice(i, 1);
    d.widgets.unshift(m);
    selectSingle(0);
    setDraft({ ...d });
    onChange();
  };

  const nudgeWidgets = (indices: number[], dx: number, dy: number) => {
    const d = draftRef.current;
    if (!d || !indices.length) return;
    const movable = indices.filter(i => d.widgets[i] && !(d.widgets[i] as NodeBase).locked);
    if (!movable.length) return;
    if (Date.now() - lastPushRef.current > 500) pushHistory();
    for (const i of movable) {
      const w = d.widgets[i] as FreePos;
      w.x = Math.max(0, Math.min((w.x ?? 0) + dx, d.canvas.w - 24));
      w.y = Math.max(0, Math.min((w.y ?? 0) + dy, d.canvas.h - 8));
    }
    setDraft({ ...d });
    onChange();
  };

  const nudgePrompt = (dx: number, dy: number) => {
    const d = draftRef.current;
    const p = d?.prompt;
    if (!d || !p) return;
    if (Date.now() - lastPushRef.current > 500) pushHistory();
    const pad = d.canvas.padding || [12, 24];
    p.x = Math.max(0, Math.min((p.x ?? pad[1]) + dx, d.canvas.w - 24));
    p.y = Math.max(0, Math.min((p.y ?? pad[0]) + dy, d.canvas.h - 8));
    setDraft({ ...d });
    onChange();
  };

  const resetPromptPos = () => {
    const d = draftRef.current;
    if (!d?.prompt) return;
    pushHistory();
    const pad = d.canvas.padding || [12, 24];
    d.prompt.x = pad[1];
    d.prompt.y = pad[0];
    setDraft({ ...d });
    onChange();
  };

  const removePrompt = () => {
    const d = draftRef.current;
    if (!d || !d.prompt) return;
    pushHistory();
    delete d.prompt;
    setSelPrompt(false);
    setDraft({ ...d });
    onChange();
  };

  const commitRename = () => {
    const d = draftRef.current;
    if (!d || !renaming) return;
    const name = renaming.v.trim();
    if (renaming.path != null) {
      if ((d.groups?.[renaming.path] ?? "") !== name) {
        pushHistory();
        if (!d.groups || typeof d.groups !== "object") d.groups = {};
        if (name) d.groups[renaming.path] = name;
        else delete d.groups[renaming.path];
        setDraft({ ...d });
        onChange();
      }
    } else if (renaming.leaf != null) {
      const w = d.widgets[renaming.leaf] as { label?: string } | undefined;
      if (w && (w.label ?? "") !== name) {
        pushHistory();
        if (name) w.label = name;
        else delete w.label;
        setDraft({ ...d });
        onChange();
      }
    }
    setRenaming(null);
  };

  const setVisibleOf = (indices: number[], hide: boolean) => {
    const d = draftRef.current;
    if (!d || !indices.length) return;
    pushHistory();
    indices.forEach(i => {
      const w = d.widgets[i] as NodeBase;
      if (hide) w.visible = false;
      else delete w.visible;
    });
    setDraft({ ...d });
    onChange();
  };

  const setLockedOf = (indices: number[], lock: boolean) => {
    const d = draftRef.current;
    if (!d || !indices.length) return;
    pushHistory();
    indices.forEach(i => {
      const w = d.widgets[i] as NodeBase;
      if (lock) w.locked = true;
      else delete w.locked;
    });
    setDraft({ ...d });
    onChange();
  };

  const toggleVisible = (i: number) =>
    setVisibleOf([i], (draftRef.current?.widgets[i] as NodeBase)?.visible !== false);
  const toggleLocked = (i: number) =>
    setLockedOf([i], !(draftRef.current?.widgets[i] as NodeBase)?.locked);

  const openCtx = (e: React.MouseEvent, kind: "widget" | "prompt", i: number, targets?: number[]) => {
    e.preventDefault();
    e.stopPropagation();
    if (kind === "widget") {
      if (targets) {
        if (!targets.every(j => multiRef.current.includes(j))) setMulti(targets);
        setSelected(i);
        setSelPrompt(false);
      } else if (multiRef.current.includes(i)) { setSelected(i); setSelPrompt(false); }
      else selectWidget(i);
    } else { setSelected(null); setMulti([]); setSelPrompt(true); }
    setCtxMenu({ x: e.clientX, y: e.clientY, kind, i });
  };

  const zoomSelection = () => {
    const el = wrapRef.current;
    const rs = (selPrompt ? [promptRef.current] : multiRef.current.map(i => rectsRef.current[i]))
      .filter((r): r is Rect => !!r);
    if (!el || !rs.length) return;
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    const w = Math.max(1, ...rs.map(r => r.x+r.w-x)), h = Math.max(1, ...rs.map(r => r.y+r.h-y));
    const scale = Math.min(4,(el.clientWidth - 116)/w,(el.clientHeight - 170)/h);
    const canvas = draftRef.current?.canvas;
    const centerY = canvas && canvas.h * scale < el.clientHeight - 150 ? canvas.h/2 : y+h/2;
    setZoom(scale, {x:x+w/2, y:centerY});
  };

  const beforePreview = useRef<{z:number;x:number;y:number} | null>(null);
  const togglePreview = () => {
    const view = wrapRef.current?.getBoundingClientRect(), box = canvasBoxRef.current?.getBoundingClientRect();
    if (!preview) {
      beforePreview.current = zoom !== null && view && box ? { z:pvScale,
        x:(view.left+view.width/2-box.left)/pvScale, y:(view.top+view.height/2-16-box.top)/pvScale } : null;
      setZoom(null);
    }
    setCtxMenu(null); setHover(null);
    setPreview(v => !v);
  };
  useEffect(() => {
    if (!preview && beforePreview.current) {
      const pos = beforePreview.current;
      beforePreview.current = null;
      setZoom(pos.z,pos);
    }
  },[preview,setZoom]);
  const togglePanel = (left: boolean, open = !(left ? showLayers : showProps)) => {
    setFocus(false);
    if (window.innerWidth < 960 && open) (left ? setPropsOpen : setLayersOpen)(false);
    (left ? setLayersOpen : setPropsOpen)(open);
    if (window.innerWidth >= 960) localStorage.setItem(left ? "hwobs.editorLayers" : PANEL_KEY, open ? "1" : "0");
  };
  useEffect(() => {
    const blur = () => setSpaceDown(false);
    const resize = () => { if (window.innerWidth < 960 && document.activeElement?.tagName !== "INPUT") { setPropsOpen(false); setLayersOpen(false); } };
    window.addEventListener("blur", blur);
    window.addEventListener("resize", resize);
    return () => { window.removeEventListener("blur", blur); window.removeEventListener("resize", resize); };
  }, []);

  useEditorShortcuts({
    draftRef, multiRef, grpEnteredRef,
    selected, selPrompt, preview, focus,
    disabled: Boolean(saveComp || tplOpen),
    cancelTreeDrag, save, undoEdit, redoEdit, togglePreview,
    setDrawing, setHand, setFocus, setSpaceDown, setZoom, zoomSelection,
    setMulti, setSelected, setSelPrompt, setCtxMenu, setAddOpen,
    enterGrp, enterGroupAt, groupSel, ungroupSel,
    duplicateWidget, duplicateWidgets, removeWidget, removeWidgets, removePrompt,
    nudgeWidgets, nudgePrompt,
  });

  // --- 渲染 ------------------------------------------------------------------

  if (!draft || !metrics) {
    return (
      <main className="fixed inset-y-0 right-0 z-10 flex items-center justify-center bg-background transition-[left] duration-300 ease-in-out motion-reduce:transition-none"
        style={{ left: 0 }}>
        {loadError || shared.offline || shared.detailError ? <div className="actions">
          <button className="button" onClick={() => { void loadConfig(); void shared.refreshAll(); }}>载入失败，点击重试</button>
          {loadError && !shared.offline && <button className="button" disabled={saving} onClick={undoSaved}>还原上一版</button>}
        </div> :
          <span className="text-sm text-default-500">载入中…</span>}
      </main>
    );
  }

  const classicCount = draft.widgets.filter(w => w.type === "cards" || w.type === "chips").length;

  return (
    <main className="studio-root" data-preview={preview}>
      <EditorToolbar isolated={meta?.studio_preview} simulation={simulation} setSimulation={setSimulation} metrics={metrics} dirty={dirty} saving={saving} conflict={conflict} preview={preview}
        classicCount={classicCount} canUndo={!!histRef.current.length} canRedo={!!redoRef.current.length}
        undo={undoEdit} redo={redoEdit} save={save} discard={discardDraft} revert={undoSaved}
        explode={explodeAllClassic} refresh={() => { void shared.refreshAll(); void loadConfig(); }} templates={() => setTplOpen(true)}
        library={() => { togglePanel(true,true); setAddOpen(true); }} togglePreview={togglePreview}/>
      {(shared.offline || shared.detailError) && <div className="notice" role="alert">
        {shared.offline ? "暂时无法获取实时数据" : shared.detailError} <button onClick={shared.refreshAll}>重新连接</button>
      </div>}
      {conflict ? <div className="notice">
        此草稿基于其他版本。可在模板库导出草稿，再载入最新发布版式。
        <button onClick={discardDraft}>重新载入</button>
      </div> : null}

      <div className="studio-body">
        {showLayers && (
          <LayersPanel
            hover={hover} onHover={setHover} close={() => togglePanel(true)} width={layersW} draft={draft} meta={meta}
            selected={selected} multi={multi} selPrompt={selPrompt}
            grpEntered={grpEntered} closedGrp={closedGrp} setClosedGrp={setClosedGrp}
            renaming={renaming} setRenaming={setRenaming} commitRename={commitRename}
            treeDragging={treeDragging} components={components} setComponents={setComponents}
            addOpen={addOpen} setAddOpen={setAddOpen}
            addMenuRef={addMenuRef} treeContRef={treeContRef} dndLineRef={dndLineRef}
            treeJustDraggedRef={treeJustDraggedRef}
            onStartResize={startLayersResize}
            exitGroupLevel={() => {
              const segs = grpEnteredRef.current.split("/");
              segs.pop();
              enterGrp(segs.join("/"));
            }}
            selectWidget={selectWidget} selectSingle={i => { selectSingle(i); revealLayer(i); }}
            selectPrompt={() => { revealLayer(-1); setMulti([]); setSelected(null); setSelPrompt(true); }}
            selectGroup={(members, additive) => {
              if (additive) {
                const next = members.every(j => multi.includes(j))
                  ? multi.filter(j => !members.includes(j)) : [...new Set([...multi, ...members])];
                setMulti(next); setSelected(next[next.length-1] ?? null); setSelPrompt(false);
                return;
              }
              setMulti(members);
              setSelected(members[members.length - 1]);
              setSelPrompt(false);
            }}
            treeDragPending={treeDragPending} openCtx={openCtx}
            toggleVisible={toggleVisible} toggleLocked={toggleLocked}
            setVisibleOf={setVisibleOf} setLockedOf={setLockedOf}
            removePrompt={removePrompt}
            ungroupMembers={members => {
              setMulti(members);
              setSelected(members[members.length - 1]);
              ungroupSel(members);
            }}
            addFree={addFree} insertComponent={insertComponent}
          />
        )}

        <CanvasStage
          draft={draft} meta={meta} pvKey={pvKey} pvScale={pvScale} spaceDown={spaceRef.current}
          preview={preview} focus={focus} zoom={setZoom} addFree={addFree} hover={hover} onHover={setHover}
          rects={rects} promptRect={promptRect} multi={multi} selPrompt={selPrompt}
          drawing={drawing}
          onCancelDraw={() => setDrawing(false)}
          onFinishCurve={geom => {
            const d = draftRef.current;
            if (!d) return;
            pushHistory();
            const created = createWidget("curve", d.widgets.length, metrics, meta);
            Object.assign(created, geom);
            if (grpEnteredRef.current) created.group = grpEnteredRef.current;
            d.widgets.push(created);
            const idx = d.widgets.length - 1;
            setDrawing(false);
            setSelected(idx);
            setMulti([idx]);
            setSelPrompt(false);
            onDraftCommit();
          }}
          onCurveBeginEdit={pushHistory}
          onCurveMutate={onDraftCommit}
          wrapRef={wrapRef} canvasBoxRef={canvasBoxRef} frameRef={frameRef}
          boxRefs={boxRefs} promptBoxRef={promptBoxRef} multiBoxRef={multiBoxRef}
          vgRef={vgRef} hgRef={hgRef} spaceGuideRef={spaceGuideRef} dimRef={dimRef} bandRef={bandRef}
          pushPreview={pushPreview}
          onBgMouseDown={e => {
            if (e.button === 1 || (e.button === 0 && spaceRef.current)) startPan(e);
            else if (e.button === 0) {
              clearSel();
              enterGrp("");
              startBand(e.clientX, e.clientY);
            }
          }}
          onDown={onDown} onPromptDown={onPromptDown} onGroupResizeDown={onGroupResizeDown}
          enterGroupAt={enterGroupAt} openCtx={openCtx}
        >
          {!preview && <CanvasTools scale={pvScale} zoom={setZoom} grid={gridOn} step={gridStep}
            snap={snapOn} hand={hand} setHand={setHand} drawing={drawing} setDrawing={setDrawing}
            toggleGrid={() => setGridOn(v=>!v)}
            toggleSnap={() => setSnapOn(v=>!v)} showLayers={showLayers} showProps={showProps}
            toggleLayers={() => togglePanel(true)} toggleProps={() => togglePanel(false)}
            focus={focus} toggleFocus={() => setFocus(v=>!v)} hasSelection={!!multi.length || selPrompt}
            zoomSelection={zoomSelection}/>}
        </CanvasStage>

        {showProps && (
          <InspectorPanel
            close={() => togglePanel(false)} clearSel={clearSel} width={Math.min(propsW, window.innerWidth - 28)} draft={draft} metrics={metrics} meta={meta}
            selected={selected} multi={multi} selPrompt={selPrompt} promptRect={promptRect}
            onStartResize={startPropsResize} onDraftCommit={onDraftCommit}
            onChange={onChange}
            groupSel={groupSel} ungroupSel={() => ungroupSel()} alignSel={alignSel}
            duplicateWidget={duplicateWidget} duplicateWidgets={duplicateWidgets}
            saveSelectionAsComponent={saveSelectionAsComponent}
            removeWidget={removeWidget} removeWidgets={removeWidgets} removePrompt={removePrompt}
            moveLayer={moveLayer} toFront={toFront} toBack={toBack}
          />
        )}
      </div>

      {!preview && <StudioStatus check={clipping ? {errors:check?.errors??[],warnings:[...(check?.warnings??[]),clipping]} : check} msg={msg.text} count={multi.length} prompt={selPrompt} focus={zoomSelection}/>}

      {ctxMenu && <EditorContextMenu menu={ctxMenu} close={closeCtx} multi={multi}
          widgetType={draft.widgets[ctxMenu.i]?.type}
          duplicateWidget={duplicateWidget} duplicateWidgets={duplicateWidgets}
          explodeCards={explodeCards} explodeChips={explodeChips}
          saveSelectionAsComponent={saveSelectionAsComponent}
          moveLayer={moveLayer} toFront={toFront} toBack={toBack}
          removeWidget={removeWidget} removeWidgets={removeWidgets}
          resetPromptPos={resetPromptPos} removePrompt={removePrompt}
      />}

      <TemplatePicker metrics={metrics} meta={meta} isOpen={tplOpen} onOpenChange={setTplOpen} onPick={applyPreset} current={draft} />

      {saveComp && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60"
          onMouseDown={() => setSaveComp(null)}>
          <div className="w-96 rounded-2xl bg-[#26262a] p-5 shadow-2xl" onMouseDown={e => e.stopPropagation()}>
            <SubTitle>存为自定义组件</SubTitle>
            <Hint className="mb-3 mt-1 text-sm">
              保存选中的 {saveComp.widgets.length} 个部件（相对位置与分组原样保留），
              之后在「部件库 → 我的组件」一键取用。
            </Hint>
            <TF value={saveComp.name} placeholder="组件名字（必填）"
              onChange={v => setSaveComp({ ...saveComp, name: v })} />
            <div className="mt-4 flex justify-end gap-2">
              <Btn size="sm" variant="secondary" className="rounded-lg bg-[#1a1a1d] px-4 hover:bg-[#222226]"
                onPress={() => setSaveComp(null)}>取消</Btn>
              <Btn size="sm" className="rounded-lg px-4" isDisabled={!saveComp.name.trim()}
                onPress={commitSaveComponent}>保存</Btn>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
