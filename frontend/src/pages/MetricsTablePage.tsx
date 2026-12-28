import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/modal";
import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Radio, Search, Trash2 } from "lucide-react";
import { api, fmt } from "../api";
import { toast } from "../lib/toast";
import type { Metric, SourcesConfig } from "../types";
import type { Shared } from "../shared";
import { Btn, TSwitch } from "../ui";

const filters = ["全部", "版式使用中", "无数据", "自定义"] as const;
const SOURCE_FILTERS = [
  { id: "", label: "全部来源" },
  { id: "aida64", label: "AIDA64" },
  { id: "hwinfo", label: "HWiNFO64" },
  { id: "nvml", label: "NVML" },
  { id: "winapi", label: "Windows" },
  { id: "formula", label: "公式运算" },
] as const;

const PROV_LABELS: Record<string, string> = {
  aida64: "AIDA64",
  hwinfo: "HWiNFO64",
  nvml: "NVML",
  winapi: "Windows",
  formula: "公式",
};

const PROV_TONE: Record<string, string> = {
  aida64: "border-[#98c379]/40 bg-[#98c379]/12 text-[#98c379]",
  hwinfo: "border-[#61afef]/40 bg-[#61afef]/12 text-[#61afef]",
  nvml: "border-[#e5c07b]/40 bg-[#e5c07b]/12 text-[#e5c07b]",
  winapi: "border-[#c678dd]/40 bg-[#c678dd]/12 text-[#c678dd]",
  formula: "border-[#56b6c2]/40 bg-[#56b6c2]/12 text-[#56b6c2]",
};

function parseProviders(source?: string | null): string[] {
  if (!source) return [];
  return [...new Set(source.split("+").map(part => part.split(":")[0]).filter(Boolean))];
}

function SourceBadge({ source }: { source?: string | null }) {
  if (!source) return <span className="text-xs text-default-500">无数据</span>;
  const provs = parseProviders(source);
  const first = provs[0] || "";
  const detail = source.includes(":") ? source.slice(source.indexOf(":") + 1) : source;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {provs.map(p => (
        <span key={p} className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
          PROV_TONE[p] || "border-white/15 bg-white/5 text-default-300"
        }`}>
          {PROV_LABELS[p] || p}
        </span>
      ))}
      <code className="text-[11px] text-default-400" title={source}>
        {provs.length > 1 ? source : (first ? detail : source)}
      </code>
    </span>
  );
}

export default function MetricsTablePage({ shared }: { shared: Shared }) {
  const { metrics, hw, check } = shared;
  const [pending, setPending] = useState<Metric | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("全部");
  const [srcFilter, setSrcFilter] = useState<string>("");
  const [srcCfg, setSrcCfg] = useState<SourcesConfig | null>(null);
  const [srcOpen, setSrcOpen] = useState(false);
  const [savingSrc, setSavingSrc] = useState(false);

  const loadSources = useCallback(async () => {
    try { setSrcCfg(await api.sources()); } catch { /* ignore */ }
  }, []);

  useEffect(() => { void loadSources(); }, [loadSources]);

  const updateSources = async (order: string[], disabled: string[]) => {
    setSavingSrc(true);
    try {
      const rep = await api.saveSources({ order, disabled });
      if (!rep.saved) {
        toast.danger("保存数据源设置失败", { description: rep.error });
        return;
      }
      setSrcCfg(prev => prev ? { ...prev, order: rep.order || order, disabled: rep.disabled || disabled } : prev);
      toast.success("已更新数据源优先级", { timeout: 1800 });
      await shared.refreshAll();
    } catch {
      toast.danger("保存失败，请检查连接");
    } finally {
      setSavingSrc(false);
    }
  };

  const moveSource = (idx: number, dir: -1 | 1) => {
    if (!srcCfg) return;
    const j = idx + dir;
    if (j < 0 || j >= srcCfg.order.length) return;
    const next = [...srcCfg.order];
    [next[idx], next[j]] = [next[j], next[idx]];
    void updateSources(next, srcCfg.disabled);
  };

  const toggleSource = (id: string, enabled: boolean) => {
    if (!srcCfg) return;
    const set = new Set(srcCfg.disabled);
    if (enabled) set.delete(id);
    else set.add(id);
    void updateSources(srcCfg.order, [...set]);
  };

  const liveStatus = hw?.source_status ?? srcCfg?.status ?? {};
  const activeOrder = srcCfg?.order ?? hw?.source_order ?? ["aida64", "hwinfo", "nvml", "winapi"];
  const disabledSet = new Set(srcCfg?.disabled ?? []);

  const used = new Set(check?.referenced || []);
  const rows = (metrics ?? []).map(m => {
    const value = m.out?.split(".").reduce<unknown>((node, key) =>
      node && typeof node === "object" ? (node as Record<string, unknown>)[key] : null, hw);
    const source = hw?.sources?.[m.id];
    const provs = parseProviders(source);
    const rawSources = m.sources as Record<string, unknown> | undefined;
    const hwList = Array.isArray(rawSources?.hwinfo) ? (rawSources.hwinfo as string[]).join(", ") : "";
    const formulaExpr = (m as Metric & { formula?: string }).formula;
    const candidate = formulaExpr || m.sources?.aida64?.join(" ") || (hwList ? `HWiNFO: ${hwList}` : "")
      || m.agg || m.sources?.winapi || "派生值";
    const inUse = used.has(m.out ?? m.id) || used.has(m.id);
    return { m, value, source, provs, candidate, inUse };
  }).filter(({ m, value, source, provs, candidate, inUse }) => {
    const matches = [m.name, m.id, m.out, candidate, source].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    const matchesStatus = filter === "全部" || (filter === "版式使用中" && inUse)
      || (filter === "无数据" && value == null && !source) || (filter === "自定义" && m.custom);
    const matchesSrc = !srcFilter || provs.includes(srcFilter);
    return matches && matchesStatus && matchesSrc;
  });

  const remove = async () => {
    if (!pending) return;
    const m = pending;
    setPending(null);
    try {
      const rep = await api.removeCustomMetric(m.id);
      if (!rep.removed) return toast.danger("删除失败", { description: rep.error });
      toast.success("已删除「" + m.name + "」");
      await shared.refreshAll();
    } catch (e) { toast.danger("删除失败", { description: String(e) }); }
  };

  return <>
    <div className="page-head">
      <h1>指标总表</h1>
      <button className="button primary" onClick={() => shared.goto("custom")}><Plus size={16}/>注册指标</button>
    </div>

    {/* 可折叠的多数据源优先级与状态控制条 */}
    <section className="surface mb-4 overflow-hidden">
      <button type="button" onClick={() => setSrcOpen(v => !v)}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/[0.02]">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Radio size={16} className="text-primary"/>
          多数据源优先级
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          {activeOrder.map((id, idx) => {
            const st = liveStatus[id];
            const disabled = disabledSet.has(id);
            const online = !disabled && !!st?.online;
            return (
              <span key={id} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span className="text-default-500">→</span>}
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium ${
                  disabled
                    ? "border-white/10 bg-white/[0.02] text-default-500 line-through"
                    : online
                      ? PROV_TONE[id] || "border-white/15 bg-white/5 text-foreground"
                      : "border-white/10 bg-white/[0.03] text-default-500"
                }`}>
                  <i className={`inline-block size-1.5 rounded-full ${
                    disabled ? "bg-default-600" : online ? "bg-current" : "bg-default-500"
                  }`}/>
                  {PROV_LABELS[id] || id}
                  {online && st?.count ? <small className="opacity-80">{st.count}</small> : null}
                </span>
              </span>
            );
          })}
          <ChevronDown size={15} className={`ml-1 text-default-400 transition-transform ${srcOpen ? "rotate-180" : ""}`}/>
        </span>
      </button>

      {srcOpen && (
        <div className="border-t border-white/[0.06] px-4 py-3">
          <div className="flex flex-col gap-2">
            {activeOrder.map((id, idx) => {
              const st = liveStatus[id];
              const info = srcCfg?.meta?.[id];
              const enabled = !disabledSet.has(id);
              const online = enabled && !!st?.online;
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#161a22] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-5 shrink-0 place-items-center rounded-md bg-white/[0.06] text-xs font-bold text-default-400">
                      {idx + 1}
                    </span>
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold ${
                      enabled && online ? PROV_TONE[id] : "border-white/10 bg-white/5 text-default-400"
                    }`}>
                      {info?.label || PROV_LABELS[id] || id}
                    </span>
                    <span className="truncate text-xs text-color-desc">{info?.desc}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs ${online ? "text-success" : "text-default-500"}`}>
                      {!enabled ? "已禁用" : !online ? "未检测到" : (st?.count ? `在线 · ${st.count} 项` : "在线 · 待命")}
                    </span>
                    <button type="button" disabled={savingSrc || idx === 0} title="提高优先级"
                      onClick={() => moveSource(idx, -1)}
                      className="grid size-7 cursor-pointer place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-default-300 hover:bg-white/[0.08] disabled:opacity-30">
                      <ArrowUp size={13}/>
                    </button>
                    <button type="button" disabled={savingSrc || idx === activeOrder.length - 1} title="降低优先级"
                      onClick={() => moveSource(idx, 1)}
                      className="grid size-7 cursor-pointer place-items-center rounded-lg border border-white/10 bg-white/[0.03] text-default-300 hover:bg-white/[0.08] disabled:opacity-30">
                      <ArrowDown size={13}/>
                    </button>
                    <TSwitch size="sm" aria-label={`启用 ${PROV_LABELS[id] || id}`}
                      isDisabled={savingSrc}
                      isSelected={enabled}
                      onChange={v => toggleSource(id, v)}/>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>

    <section className="surface data-list">
      <div className="filters">
        <label><Search size={16}/><input type="search" placeholder="搜索指标、路径或传感器 ID" aria-label="搜索指标"
          value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="tabs">{filters.map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
        <select aria-label="按数据源筛选" value={srcFilter} onChange={e => setSrcFilter(e.target.value)}
          className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#1a1f28] px-2.5 text-xs text-foreground outline-none">
          {SOURCE_FILTERS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <span>{rows.length} 项</span>
      </div>
      <div className="table-wrap">
        <table aria-label="指标总表">
          <thead><tr>{["指标", "当前值", "实际来源", "用于版式", "主候选传感器", "操作"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(({ m, value, source, candidate, inUse }) => <tr key={m.id}>
            <td>{m.name}{m.rate_untrusted && <span className="attention" title="速率单位需按本机标定"> *</span>}
              <code>{m.out || m.id}</code></td>
            <td className="tabular-nums font-medium">{m.out ? fmt(value, m) : "中间量"}</td>
            <td><SourceBadge source={source}/></td>
            <td>{inUse ? <span className="healthy">使用中</span> : "—"}</td>
            <td><code>{candidate}</code></td>
            <td><button title={"删除" + m.name} aria-label={"删除" + m.name} onClick={() => setPending(m)}><Trash2 size={15}/></button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {rows.length === 0 && <p>{!metrics ? "正在读取指标…" : !metrics.length ? "还没有指标，请先注册。" : "没有符合条件的指标。"}</p>}
    </section>
    <Modal isOpen={!!pending} size="sm" onOpenChange={open => { if (!open) setPending(null); }}>
      <ModalContent>
        <ModalHeader>删除「{pending?.name}」？</ModalHeader>
        <ModalBody><p className="text-sm text-color-desc">删除会影响引用该指标的模板。正在使用或被其他指标依赖的项目无法直接删除。</p></ModalBody>
        <ModalFooter>
          <Btn variant="secondary" onPress={() => setPending(null)}>取消</Btn>
          <Btn variant="danger" onPress={remove}>删除</Btn>
        </ModalFooter>
      </ModalContent>
    </Modal>
  </>;
}
