import type React from "react";
import { useCallback, useRef } from "react";
import { toast } from "../lib/toast";
import type { OverlayConfig } from "../types";

/** 编辑器撤销 / 重做历史栈 Hook：支持结构操作单步入栈与 500ms 面板连续编辑自动合并。 */
export function useHistory({
  draftRef,
  onRestore,
}: {
  draftRef: React.RefObject<OverlayConfig | null>;
  onRestore: (d: OverlayConfig) => void;
}) {
  const histRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);
  const lastPushRef = useRef(0);
  const shadowRef = useRef("");
  const lastPushKindRef = useRef<"struct" | "panel">("struct");

  const resetHistory = useCallback((initial: OverlayConfig) => {
    histRef.current = [];
    redoRef.current = [];
    shadowRef.current = JSON.stringify(initial);
    lastPushKindRef.current = "struct";
  }, []);

  const pushSnapshot = useCallback((s: string, kind: "struct" | "panel") => {
    const h = histRef.current;
    if (h[h.length - 1] === s) {
      shadowRef.current = s;
      lastPushKindRef.current = kind;
      return;
    }
    h.push(s);
    if (h.length > 60) h.shift();
    redoRef.current = [];
    shadowRef.current = s;
    lastPushRef.current = Date.now();
    lastPushKindRef.current = kind;
  }, []);

  const pushHistory = useCallback(() => {
    const d = draftRef.current;
    if (!d) return;
    pushSnapshot(JSON.stringify(d), "struct");
  }, [draftRef, pushSnapshot]);

  const syncShadow = useCallback((serialized: string) => {
    if (serialized !== shadowRef.current) {
      const topIsShadow = histRef.current[histRef.current.length - 1] === shadowRef.current;
      if (!topIsShadow &&
          (lastPushKindRef.current !== "panel" || Date.now() - lastPushRef.current > 500)) {
        pushSnapshot(shadowRef.current, "panel");
      }
      shadowRef.current = serialized;
    }
  }, [pushSnapshot]);

  const undoEdit = useCallback(() => {
    const snap = histRef.current.pop();
    const cur = draftRef.current;
    if (!snap || !cur) {
      toast.default("没有可撤销的操作", { timeout: 2000 });
      return;
    }
    redoRef.current.push(JSON.stringify(cur));
    const d = JSON.parse(snap) as OverlayConfig;
    shadowRef.current = snap;
    lastPushKindRef.current = "struct";
    onRestore(d);
  }, [draftRef, onRestore]);

  const redoEdit = useCallback(() => {
    const snap = redoRef.current.pop();
    const cur = draftRef.current;
    if (!snap || !cur) {
      toast.default("没有可重做的操作", { timeout: 2000 });
      return;
    }
    histRef.current.push(JSON.stringify(cur));
    const d = JSON.parse(snap) as OverlayConfig;
    shadowRef.current = snap;
    lastPushKindRef.current = "struct";
    onRestore(d);
  }, [draftRef, onRestore]);

  return {
    histRef,
    redoRef,
    lastPushRef,
    resetHistory,
    pushHistory,
    syncShadow,
    undoEdit,
    redoEdit,
  };
}
