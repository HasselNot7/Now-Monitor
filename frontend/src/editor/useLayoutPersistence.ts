import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, clone } from "../api";
import { clearDraft, saveDraft } from "../draftStore";
import { toast } from "../lib/toast";
import type { Shared } from "../shared";
import type { LayoutPreset, OverlayConfig } from "../types";
import { takeStoredDraft, toFree } from "./explode";

const DRAFT_KEY = "editor";

/** 版式载入 / 防抖校验 / 草稿暂存 / 发布 / 回滚 / 模板载入生命周期 Hook。 */
export function useLayoutPersistence({
  shared,
  draftRef,
  resetHistory,
  pushHistory,
  syncShadow,
  onResetView,
  onBeforeApplyPreset,
}: {
  shared: Shared;
  draftRef: React.MutableRefObject<OverlayConfig | null>;
  resetHistory: (d: OverlayConfig) => void;
  pushHistory: () => void;
  syncShadow: (serialized: string) => void;
  onResetView: () => void;
  onBeforeApplyPreset: () => void;
}) {
  const [cfg, setCfg] = useState<OverlayConfig | null>(null);
  const [draft, setDraft] = useState<OverlayConfig | null>(null);
  const revision = useRef("");
  const validation = useRef(0);
  const loading = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: "" | "ok" | "bad" | "warn" }>({ text: "", kind: "" });
  const [check, setCheck] = useState<{ errors: string[]; warnings: string[] } | null>(null);
  const [pvKey, setPvKey] = useState(0);

  draftRef.current = draft;

  const loadConfig = useCallback(async () => {
    const id = ++loading.current;
    const data = await api.overlay().catch(() => null);
    if (id !== loading.current) return;
    if (!data || !data.layout?.canvas || !Array.isArray(data.layout.widgets)) {
      setLoadError(true);
      toast.danger("无法读取已发布版式，请检查连接");
      return;
    }
    setLoadError(false);
    setPvKey(k => k + 1);
    const { layout: c } = data;
    revision.current = data.revision;
    const ticket = ++validation.current;
    const stored = takeStoredDraft(c, DRAFT_KEY);
    let d = clone(c);
    let restored = false;
    if (stored) {
      try {
        const item = JSON.parse(stored);
        const s: OverlayConfig = item.layout ?? item;
        if (!s.canvas || !Array.isArray(s.widgets)) throw new Error("草稿格式异常");
        if (item.revision && JSON.stringify(s) !== JSON.stringify(c)) revision.current = item.revision;
        if (JSON.stringify(s) !== JSON.stringify(c)) { d = s; restored = true; }
        else clearDraft(DRAFT_KEY);
      } catch { clearDraft(DRAFT_KEY); }
    }
    const wasFlow = d.canvas.mode !== "free";
    toFree(d);
    setConflict(revision.current !== data.revision);
    setCfg(c);
    setDraft(d);
    draftRef.current = d;
    resetHistory(d);
    onResetView();
    const isDirty = JSON.stringify(d) !== JSON.stringify(c);
    setDirty(isDirty);
    setMsg(restored
      ? { text: "已恢复上次没保存的排版", kind: "warn" }
      : isDirty
        ? { text: wasFlow ? "已把版式切到自由画布（还没保存）" : "有未保存的改动", kind: "warn" }
        : { text: "", kind: "" });
    const result = await api.layoutCheckDraft(d).catch(() => null);
    if (ticket === validation.current) setCheck(result);
  }, [draftRef, onResetView, resetHistory]);

  useEffect(() => {
    void loadConfig();
    return () => {
      ++loading.current;
      ++validation.current;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [loadConfig]);

  /** 面板原地改草稿后的统一提交点：同步撤销栈 + 350ms 防抖校验 + 本地暂存。 */
  const onChange = useCallback(() => {
    const d = draftRef.current;
    const c = cfg;
    if (!d || !c) return;
    const s = JSON.stringify(d);
    syncShadow(s);
    setDraft({ ...d });
    const isDirty = s !== JSON.stringify(c);
    if (isDirty) saveDraft(DRAFT_KEY, { layout: d, revision: revision.current });
    else clearDraft(DRAFT_KEY);
    setDirty(isDirty);
    setMsg(isDirty ? { text: "校验中…", kind: "" } : { text: "", kind: "" });
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const ticket = ++validation.current;
    debounceRef.current = setTimeout(async () => {
      try {
        const rep = await api.layoutCheckDraft(d);
        if (ticket !== validation.current) return;
        setCheck(rep);
        if (rep.errors?.length) {
          setMsg({ text: `✗ ${rep.errors.join("；")}`, kind: "bad" });
        } else {
          setMsg(isDirty
            ? { text: rep.warnings?.length ? `可保存（${rep.warnings.length} 条提醒）` : "可保存", kind: "warn" }
            : { text: "没有改动", kind: "" });
        }
      } catch {
        if (ticket === validation.current) setMsg({ text: "暂时无法校验，草稿仍可编辑", kind: "warn" });
      }
    }, 350);
  }, [cfg, draftRef, syncShadow]);

  const onDraftCommit = useCallback(() => {
    if (draftRef.current) setDraft({ ...draftRef.current });
    onChange();
  }, [draftRef, onChange]);

  const save = useCallback(async () => {
    if (!draftRef.current || saving || conflict || !dirty) return;
    const sent = clone(draftRef.current);
    const ticket = ++validation.current;
    setSaving(true);
    try {
      const rep = await api.saveConfig(sent, revision.current);
      if (!rep.saved) {
        if (rep.status === 412) setConflict(true);
        const reason = rep.errors?.join("；") || "请检查本地服务";
        setMsg({ text: reason, kind: "bad" });
        toast.danger("保存失败", { description: reason, timeout: 6000 });
        return;
      }
      revision.current = '"' + rep.revision + '"';
      setCfg(sent);
      const edited = JSON.stringify(draftRef.current) !== JSON.stringify(sent);
      setDirty(edited);
      if (edited) saveDraft(DRAFT_KEY, { layout: draftRef.current, revision: revision.current });
      else clearDraft(DRAFT_KEY);
      if (ticket === validation.current) {
        setCheck({ errors: [], warnings: rep.warnings ?? [] });
        setMsg({ text: "已发布", kind: "ok" });
      }
      toast.success("版式已发布", { description: "叠加层将自动更新", timeout: 2000 });
      void shared.refreshAll();
    } catch {
      toast.danger("无法确认发布结果，已保留草稿");
    } finally {
      setSaving(false);
    }
  }, [shared.refreshAll, draftRef, saving, dirty, conflict]);

  const undoSaved = useCallback(async () => {
    if (saving || !confirm("还原上一版将替换当前发布版式和本地草稿，继续吗？")) return;
    setSaving(true);
    try {
      const rep = await api.rollback(revision.current);
      if (!rep.restored) {
        toast.danger("还原失败", { description: rep.errors?.join("；") });
        return;
      }
      clearDraft(DRAFT_KEY);
      await loadConfig();
      void shared.refreshAll();
      toast.success("已还原到上一版");
    } catch {
      toast.danger("无法确认还原结果，请检查连接");
    } finally {
      setSaving(false);
    }
  }, [saving, loadConfig, shared]);

  const discardDraft = useCallback(async () => {
    if (!confirm("放弃本地草稿并重新载入已发布版式？")) return;
    clearDraft(DRAFT_KEY);
    await loadConfig();
  }, [loadConfig]);

  const applyPreset = useCallback(async (p: LayoutPreset) => {
    const d = draftRef.current;
    if (!d) return false;
    try {
      const nd = clone(p.config);
      toFree(nd);
      let report = await api.layoutCheckDraft(nd);
      let added = 0;
      if (!report.ok && report.can_seed) {
        const seeded = await api.seedPresetMetrics();
        if (seeded.error) throw new Error(seeded.error);
        added = seeded.added;
        await shared.reloadMetrics();
        report = await api.layoutCheckDraft(nd);
      }
      if (!report.ok) throw new Error(report.errors?.join("；") || "版式校验失败");
      onBeforeApplyPreset();
      pushHistory();
      draftRef.current = nd;
      setDraft(nd);
      onChange();
      toast.success(`已载入模板：${p.name}`, {
        description: added ? `已注册 ${added} 个默认指标` : undefined,
        timeout: 2000,
      });
      return true;
    } catch (e) {
      toast.danger("加载模板失败", { description: String(e), timeout: 6000 });
      return false;
    }
  }, [draftRef, onBeforeApplyPreset, onChange, pushHistory, shared]);

  return {
    cfg, draft, setDraft, saving, conflict, loadError, dirty, msg, check, pvKey,
    loadConfig, onChange, onDraftCommit, save, undoSaved, discardDraft, applyPreset,
  };
}
