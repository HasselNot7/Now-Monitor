import type React from "react";
import { useEffect, useRef, useState } from "react";
import type { OverlayConfig } from "../types";
import type { Rect } from "./geometry";
import { applyTreeDrop, resolveTreeDrop } from "./groupTree";
import type { TreeDragPending, TreeDropSpec, TreeRow } from "./groupTree";
import type { RenameState } from "./LayersPanel";

/** U3 图层树拖拽 Hook：pointer pending→active 两段式（4px 阈值），
 * 指示器 DOM 直改，松手调用纯函数 applyTreeDrop 落盘并迁移下标与路径态。 */
export function useTreeDnd({
  draftRef,
  rectsRef,
  pendingRectsRef,
  grpEnteredRef,
  renaming,
  setRenaming,
  closedGrp,
  setClosedGrp,
  setRects,
  setSelected,
  setMulti,
  setDraft,
  enterGrp,
  pushHistory,
  onChange,
}: {
  draftRef: React.RefObject<OverlayConfig | null>;
  rectsRef: React.MutableRefObject<(Rect | null)[]>;
  pendingRectsRef: React.MutableRefObject<{ rects: (Rect | null)[]; prompt: Rect | null } | null>;
  grpEnteredRef: React.RefObject<string>;
  renaming: RenameState;
  setRenaming: React.Dispatch<React.SetStateAction<RenameState>>;
  closedGrp: Set<string>;
  setClosedGrp: React.Dispatch<React.SetStateAction<Set<string>>>;
  setRects: React.Dispatch<React.SetStateAction<(Rect | null)[]>>;
  setSelected: React.Dispatch<React.SetStateAction<number | null>>;
  setMulti: React.Dispatch<React.SetStateAction<number[]>>;
  setDraft: React.Dispatch<React.SetStateAction<OverlayConfig | null>>;
  enterGrp: (p: string) => void;
  pushHistory: () => void;
  onChange: () => void;
}) {
  const treeDragRef = useRef<TreeDragPending | null>(null);
  const treeHoverRef = useRef<TreeDropSpec | null>(null);
  const treeRowsRef = useRef<TreeRow[]>([]);
  const treeContRef = useRef<HTMLDivElement>(null);
  const dndLineRef = useRef<HTMLDivElement>(null);
  const intoElRef = useRef<HTMLElement | null>(null);
  const treeJustDraggedRef = useRef(false);
  const [treeDragging, setTreeDragging] = useState<{ srcs: number[]; path?: string } | null>(null);

  const clearInto = () => {
    if (intoElRef.current) {
      intoElRef.current.classList.remove("tree-dnd-into");
      intoElRef.current = null;
    }
  };

  const clearTreeDnd = () => {
    setTreeDragging(null);
    treeHoverRef.current = null;
    dndLineRef.current?.classList.remove("show");
    clearInto();
    document.body.style.cursor = "";
  };

  const cancelTreeDrag = (): boolean => {
    if (!treeDragRef.current?.active) return false;
    treeDragRef.current = null;
    clearTreeDnd();
    return true;
  };

  const cacheTreeRows = () => {
    const cont = treeContRef.current;
    if (!cont) return;
    treeRowsRef.current = [...cont.querySelectorAll<HTMLElement>("[data-tree-row]")].map(el => {
      const r = el.getBoundingClientRect();
      return {
        el, top: r.top, bottom: r.bottom,
        leaf: el.dataset.leaf !== undefined ? Number(el.dataset.leaf) : undefined,
        group: el.dataset.group || undefined,
        depth: Number(el.dataset.depth || 0),
        prompt: el.dataset.treeRow === "prompt",
      };
    });
  };

  const treeDragPending = (e: React.MouseEvent, srcs: number[], path?: string) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
    treeDragRef.current = { srcs, path, startX: e.clientX, startY: e.clientY, active: false };
  };

  const updateIndicator = (_x: number, y: number) => {
    const cont = treeContRef.current;
    const line = dndLineRef.current;
    const d = treeDragRef.current;
    const dd = draftRef.current;
    if (!cont || !line || !d || !dd) return;
    clearInto();
    treeHoverRef.current = null;
    const cr = cont.getBoundingClientRect();
    if (y < cr.top || y > cr.bottom) { line.classList.remove("show"); return; }
    const rows = treeRowsRef.current;
    const row = rows.find(r => y >= r.top && y < r.bottom) ?? null;
    if (row && row.prompt) { line.classList.remove("show"); return; }
    const zone: 0 | 1 | 2 = !row ? 1
      : (y - row.top) / (row.bottom - row.top) < 0.25 ? 0
        : (y - row.top) / (row.bottom - row.top) > 0.75 ? 2 : 1;
    const spec = resolveTreeDrop(dd.widgets, row, zone, d);
    if (!spec) { line.classList.remove("show"); return; }
    treeHoverRef.current = spec;
    const toContent = (vy: number) => vy - cr.top + cont.scrollTop;
    if (spec.kind === "into") {
      line.classList.remove("show");
      row!.el.classList.add("tree-dnd-into");
      intoElRef.current = row!.el;
      return;
    }
    let vy: number;
    if (spec.kind === "blank") {
      const vis = rows.filter(r => !r.prompt);
      const last = vis[vis.length - 1];
      if (!last) { line.classList.remove("show"); return; }
      vy = last.bottom;
    } else {
      vy = zone === 0 ? row!.top : row!.bottom;
    }
    line.style.top = `${toContent(vy) - 1}px`;
    line.classList.add("show");
  };

  const commitDrop = (d: TreeDragPending) => {
    const spec = treeHoverRef.current;
    const dd = draftRef.current;
    if (!spec || !dd) return;
    pushHistory();
    pendingRectsRef.current = null;
    const { indexMap, orig } = applyTreeDrop(dd.widgets, d, spec);
    const newRects = dd.widgets.map(w => rectsRef.current[orig.indexOf(w)] ?? null);
    rectsRef.current = newRects;
    setRects(newRects);
    setSelected(prev => (prev != null ? indexMap.get(prev) ?? null : prev));
    setMulti(prev => prev.map(i => indexMap.get(i) ?? i));
    if (renaming && renaming.leaf != null) {
      if (d.srcs.includes(renaming.leaf)) setRenaming(null);
      else if (indexMap.has(renaming.leaf)) setRenaming({ ...renaming, leaf: indexMap.get(renaming.leaf)! });
    }
    if (spec.kind === "into" && d.path != null) {
      const P = d.path, T = spec.path;
      if (closedGrp.size) {
        setClosedGrp(new Set([...closedGrp].map(p =>
          p === P || p.startsWith(P + "/") ? T + p.slice(P.length) : p)));
      }
      if (renaming && renaming.path != null &&
        (renaming.path === P || renaming.path.startsWith(P + "/"))) setRenaming(null);
      if (grpEnteredRef.current === P || grpEnteredRef.current.startsWith(P + "/")) enterGrp("");
    }
    setDraft({ ...dd });
    onChange();
  };

  const handlersRef = useRef({ cache: cacheTreeRows, update: updateIndicator, commit: commitDrop, clear: clearTreeDnd });
  handlersRef.current = { cache: cacheTreeRows, update: updateIndicator, commit: commitDrop, clear: clearTreeDnd };

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = treeDragRef.current;
      if (!d) return;
      if (!d.active) {
        if (Math.abs(e.clientX - d.startX) < 4 && Math.abs(e.clientY - d.startY) < 4) return;
        d.active = true;
        setTreeDragging({ srcs: d.srcs, path: d.path });
        handlersRef.current.cache();
        document.body.style.cursor = "grabbing";
      }
      handlersRef.current.update(e.clientX, e.clientY);
    };
    const up = () => {
      const d = treeDragRef.current;
      if (!d) return;
      treeDragRef.current = null;
      try {
        if (d.active) {
          treeJustDraggedRef.current = true;
          handlersRef.current.commit(d);
        }
      } finally {
        handlersRef.current.clear();
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  return {
    treeDragRef,
    treeContRef,
    dndLineRef,
    treeJustDraggedRef,
    treeDragging,
    treeDragPending,
    cancelTreeDrag,
  };
}
