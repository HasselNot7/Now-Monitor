import type React from "react";
import { useEffect } from "react";
import { toast } from "../lib/toast";
import type { OverlayConfig } from "../types";

/** 编辑器全局键盘快捷键 Hook（保存 / 撤销重做 / 方向键 1px & Shift+10px 微调 / 缩放 / 成组 / 工具切换）。 */
export function useEditorShortcuts({
  draftRef,
  multiRef,
  grpEnteredRef,
  selected,
  selPrompt,
  preview,
  focus,
  disabled,
  cancelTreeDrag,
  save,
  undoEdit,
  redoEdit,
  togglePreview,
  setDrawing,
  setHand,
  setFocus,
  setSpaceDown,
  setZoom,
  zoomSelection,
  setMulti,
  setSelected,
  setSelPrompt,
  setCtxMenu,
  setAddOpen,
  enterGrp,
  enterGroupAt,
  groupSel,
  ungroupSel,
  duplicateWidget,
  duplicateWidgets,
  removeWidget,
  removeWidgets,
  removePrompt,
  nudgeWidgets,
  nudgePrompt,
}: {
  draftRef: React.RefObject<OverlayConfig | null>;
  multiRef: React.RefObject<number[]>;
  grpEnteredRef: React.RefObject<string>;
  selected: number | null;
  selPrompt: boolean;
  preview: boolean;
  focus: boolean;
  disabled: boolean;
  cancelTreeDrag: () => boolean;
  save: () => void;
  undoEdit: () => void;
  redoEdit: () => void;
  togglePreview: () => void;
  setDrawing: React.Dispatch<React.SetStateAction<boolean>>;
  setHand: React.Dispatch<React.SetStateAction<boolean>>;
  setFocus: React.Dispatch<React.SetStateAction<boolean>>;
  setSpaceDown: React.Dispatch<React.SetStateAction<boolean>>;
  setZoom: (v: number | null, target?: { x: number; y: number }) => void;
  zoomSelection: () => void;
  setMulti: React.Dispatch<React.SetStateAction<number[]>>;
  setSelected: React.Dispatch<React.SetStateAction<number | null>>;
  setSelPrompt: React.Dispatch<React.SetStateAction<boolean>>;
  setCtxMenu: (v: null) => void;
  setAddOpen: (v: boolean) => void;
  enterGrp: (p: string) => void;
  enterGroupAt: (i: number) => void;
  groupSel: () => void;
  ungroupSel: () => void;
  duplicateWidget: (i: number) => void;
  duplicateWidgets: (indices: number[]) => void;
  removeWidget: (i: number) => void;
  removeWidgets: (indices: number[]) => void;
  removePrompt: () => void;
  nudgeWidgets: (indices: number[], dx: number, dy: number) => void;
  nudgePrompt: (dx: number, dy: number) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (cancelTreeDrag() || e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      if (disabled || e.isComposing || t?.closest('dialog,[role="dialog"],[role="listbox"]')) return;
      const typing = t?.matches("input,textarea,select") || t?.isContentEditable;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (ctrl && k === "s") { e.preventDefault(); save(); return; }
      if (!typing && !ctrl && (k === "p" || (preview && k === "escape"))) { togglePreview(); return; }
      if (preview) return;

      if (!typing && !ctrl && !e.altKey) {
        if (k === "v" || k === "h") { setDrawing(false); setHand(k === "h"); return; }
        if (k === "c") { setHand(false); setDrawing(v => !v); return; }
        if (k === "f" || (focus && k === "escape")) { setFocus(v => !v); return; }
        if (e.shiftKey && e.code === "Digit2") { e.preventDefault(); zoomSelection(); return; }
      }
      if (ctrl && k === "a" && !typing) {
        e.preventDefault();
        const all = draftRef.current?.widgets.flatMap((w, i) => w.visible === false ? [] : [i]) ?? [];
        setMulti(all);
        setSelected(all[all.length - 1] ?? null);
        setSelPrompt(false);
        return;
      }
      if (ctrl && (k === "z" || k === "y") && !typing) {
        e.preventDefault();
        if (k === "y" || e.shiftKey) redoEdit();
        else undoEdit();
        return;
      }
      if (ctrl && k === "g" && !typing) {
        e.preventDefault();
        if (e.shiftKey) ungroupSel();
        else groupSel();
        return;
      }
      if (e.key === "Escape" && !typing) {
        if (grpEnteredRef.current) {
          const segs = grpEnteredRef.current.split("/");
          segs.pop();
          enterGrp(segs.join("/"));
          return;
        }
        setSelected(null); setSelPrompt(false); setMulti([]); setCtxMenu(null); setAddOpen(false);
        return;
      }
      if (e.key === "Enter" && !typing && (selected != null || multiRef.current.length > 0)) {
        const at = selected ?? multiRef.current[multiRef.current.length - 1];
        if (at != null && at >= 0) { e.preventDefault(); enterGroupAt(at); }
        return;
      }
      if (!typing && e.code === "Space" && !ctrl) {
        if (t?.closest("button") && t.matches(":focus-visible")) return;
        if (!e.repeat) setSpaceDown(true);
        e.preventDefault();
        return;
      }
      if (e.shiftKey && !ctrl && !typing) {
        if (e.code === "Digit1") { e.preventDefault(); setZoom(null); return; }
        if (e.code === "Digit0") { e.preventDefault(); setZoom(1); return; }
      }
      if (selected == null && !selPrompt) return;

      if (ctrl && k === "d" && !typing) {
        e.preventDefault();
        if (multiRef.current.length > 1) duplicateWidgets(multiRef.current);
        else if (selected != null) duplicateWidget(selected);
        else toast.default("命令行装饰只有一个，不支持复制", { timeout: 2000 });
        return;
      }
      if (e.key === "Delete" && !typing) {
        if (multiRef.current.length > 1) removeWidgets(multiRef.current);
        else if (selected != null) removeWidget(selected);
        else removePrompt();
        return;
      }
      if (!typing && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (multiRef.current.length > 1) nudgeWidgets(multiRef.current, dx, dy);
        else if (selected != null) nudgeWidgets([selected], dx, dy);
        else nudgePrompt(dx, dy);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  });
}
