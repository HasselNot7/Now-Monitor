import { Checkbox } from "@heroui/checkbox";
import { Input } from "@heroui/input";
import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/modal";
import { useCallback, useEffect, useRef, useState } from "react";
import { Calculator, Pencil, Plus, RefreshCw, Search, Trash2, Wand2 } from "lucide-react";
import { api, fmt } from "../api";
import { toast } from "../lib/toast";
import type { Metric, UnknownSensor } from "../types";
import type { Shared } from "../shared";
import { Btn, Hint, Page, Section } from "../ui";

type ExtMetric = Metric & {
  formula?: string;
  na_zero?: boolean;
  warn?: { op: string; value: number };
  sources?: { aida64?: string[]; hwinfo?: string[]; winapi?: string };
};

const FORMULA_PRESETS = [
  { name: "整机核心功耗", out_key: "total_power", expr: "{cpu.power_w} + {gpu.power_w}", unit: "W", digits: "1" },
  { name: "最高核心温度", out_key: "max_temp", expr: "max({cpu.temp}, {gpu.temp})", unit: "°C", digits: "0" },
  { name: "显卡热点温差", out_key: "gpu_delta_temp", expr: "{gpu.hotspot} - {gpu.temp}", unit: "°C", digits: "0" },
  { name: "总网络带宽", out_key: "net_total", expr: "{net.up_mbps} + {net.down_mbps}", unit: "Mbps", digits: "2" },
  { name: "CPU/GPU 均载", out_key: "avg_load", expr: "({cpu.usage} + {gpu.usage}) / 2", unit: "%", digits: "0" },
];

const OPS = ["+", "-", "*", "/", "(", ")", "max(", "min(", "abs("];

function inferUnit(s: UnknownSensor): string {
  if (s.unit) return s.unit;
  const id = s.id.toUpperCase();
  if (id.startsWith("T")) return "°C";
  if (id.startsWith("F")) return "RPM";
  if (id.startsWith("P")) return "W";
  if (id.startsWith("V")) return "V";
  if (id.endsWith("UTI") || id.endsWith("USAGE")) return "%";
  if (id.endsWith("CLK")) return "MHz";
  return "";
}

function customKind(m: ExtMetric): { label: string; cls: string; source: string } {
  if (m.formula) {
    return {
      label: "公式",
      cls: "border-[#56b6c2]/40 bg-[#56b6c2]/12 text-[#56b6c2]",
      source: m.formula,
    };
  }
  if (m.sources?.hwinfo?.length) {
    return {
      label: "HWiNFO64",
      cls: "border-[#61afef]/40 bg-[#61afef]/12 text-[#61afef]",
      source: m.sources.hwinfo.join(", "),
    };
  }
  return {
    label: "AIDA64",
    cls: "border-[#98c379]/40 bg-[#98c379]/12 text-[#98c379]",
    source: m.sources?.aida64?.join(", ") || "—",
  };
}

/** 自定义指标：独立管理表（可实时看值/编辑/删除）+ 公式运算创建 + 未知传感器注册。 */
export default function CustomMetricsPage({ shared }: { shared: Shared }) {
  const [unknown, setUnknown] = useState<{ ok: boolean; error?: string; unknown: UnknownSensor[] } | null>(null);
  const [openForm, setOpenForm] = useState<string | null>(null);
  const [editing, setEditing] = useState<ExtMetric | null>(null);
  const [query, setQuery] = useState("");
  const [provFilter, setProvFilter] = useState<"all" | "aida64" | "hwinfo">("all");
  const [seeding, setSeeding] = useState(false);

  const reload = useCallback(async () => {
    try { setUnknown(await api.unknownSensors()); } catch { setUnknown({ ok: false, unknown: [], error: "读取失败，请检查连接后重试" }); }
  }, []);

  useEffect(() => { reload(); }, [reload, shared.hw?.exported, shared.hw?.metrics_revision]);

  const afterChange = async () => {
    await Promise.all([shared.refreshAll(), reload()]);
  };

  const seedPreset = async () => {
    setSeeding(true);
    try {
      const rep = await api.seedPresetMetrics();
      if (rep.error) {
        toast.danger("加载失败", { description: rep.error, timeout: 6000 });
      } else {
        toast.success(rep.added ? `已注册 ${rep.added} 个默认指标` : "默认指标集已都在了", { timeout: 2000 });
        await afterChange();
      }
    } catch (e) {
      toast.danger("加载失败", { description: String(e), timeout: 6000 });
    } finally {
      setSeeding(false);
    }
  };

  const remove = async (m: ExtMetric) => {
    if (!confirm(`确定删除自定义指标「${m.name}」？`)) return;
    try {
      const result = await api.removeCustomMetric(m.id);
      if (!result.removed) return toast.danger("删除失败", { description: result.error });
      toast.default(`已删除「${m.name}」`);
      await afterChange();
    } catch { toast.danger("请求失败，请检查连接"); }
  };

  const allUnknown = unknown?.unknown ?? [];
  const aidaCount = allUnknown.filter(s => (s.provider ?? "aida64") === "aida64").length;
  const hwCount = allUnknown.filter(s => s.provider === "hwinfo").length;

  const visible = allUnknown.filter(s => {
    const prov = s.provider ?? "aida64";
    if (provFilter !== "all" && prov !== provFilter) return false;
    return (s.id + " " + s.label + " " + (s.unit || "")).toLowerCase().includes(query.toLowerCase().trim());
  });
  const customs = ((shared.metrics || []) as ExtMetric[]).filter(m => m.custom);
  const activeSources = shared.hw?.active_sources ?? [];

  const readVal = (m: ExtMetric) => m.out?.split(".").reduce<unknown>(
    (node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : null),
    shared.hw,
  );

  return (
    <Page title="自定义指标">
      {/* 1. 已创建的自定义指标独立管理表 */}
      <Section title={`我的自定义指标${customs.length ? ` (${customs.length})` : ""}`} divider={false}>
        <div className="surface data-list">
          {customs.length === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-color-desc">
              暂无自定义指标，可在下方通过公式创建或从待注册传感器添加。
            </div>
          ) : (
            <div className="table-wrap">
              <table aria-label="我的自定义指标">
                <thead>
                  <tr>
                    {["类型", "名称与路径", "公式 / 来源传感器", "当前值", "告警阈值", "操作"].map(h => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {customs.map(m => {
                    const info = customKind(m);
                    const val = readVal(m);
                    return (
                      <tr key={m.id}>
                        <td>
                          <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${info.cls}`}>
                            {m.formula && <Calculator size={11} />}
                            {info.label}
                          </span>
                        </td>
                        <td>
                          {m.name}
                          <code>{m.out || m.id}</code>
                        </td>
                        <td>
                          <code title={info.source}>{info.source}</code>
                        </td>
                        <td className="tabular-nums font-medium">{fmt(val, m)}</td>
                        <td className="text-xs text-color-desc tabular-nums">
                          {m.warn ? `${m.warn.op} ${m.warn.value}${m.unit ? " " + m.unit : ""}` : "—"}
                        </td>
                        <td>
                          <div className="inline-flex items-center gap-1.5">
                            <button type="button" title={`编辑「${m.name}」`} aria-label={`编辑 ${m.name}`}
                              onClick={() => setEditing(m)}>
                              <Pencil size={14} />
                            </button>
                            <button type="button" title={`删除「${m.name}」`} aria-label={`删除 ${m.name}`}
                              onClick={() => void remove(m)}>
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Section>

      {/* 2. 新建公式运算指标 */}
      <Section title="新建公式运算指标" divider={false}>
        <FormulaBuilder metrics={shared.metrics || []} onCreated={afterChange} />
      </Section>

      {/* 3. 待注册传感器 */}
      <Section title="待注册传感器" divider={false}
        right={
          <Btn size="sm" isLoading={seeding} onPress={seedPreset}>
            <Wand2 size={15} />
            一键注册默认指标集
          </Btn>
        }>
        {activeSources.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-color-desc">
            <span>在线源</span>
            {activeSources.map(src => (
              <span key={src} className="rounded-full border border-white/10 bg-[#1a1f28] px-2.5 py-0.5 text-foreground">
                {src}
              </span>
            ))}
          </div>
        )}

        <div className="surface data-list">
          <div className="filters">
            <label><Search size={16}/><input type="search" aria-label="搜索传感器" placeholder="搜索传感器 ID、名称或单位"
              value={query} onChange={e => setQuery(e.target.value)}/></label>
            <div className="tabs">
              <button aria-pressed={provFilter === "all"} onClick={() => setProvFilter("all")}>全部 ({allUnknown.length})</button>
              <button aria-pressed={provFilter === "aida64"} onClick={() => setProvFilter("aida64")}>AIDA64 ({aidaCount})</button>
              <button aria-pressed={provFilter === "hwinfo"} onClick={() => setProvFilter("hwinfo")}>HWiNFO64 ({hwCount})</button>
            </div>
            <button className="button" onClick={reload}><RefreshCw size={14}/>重新扫描</button>
            <span>{visible.length} 项</span>
          </div>
          <div className="table-wrap">
            {!unknown ? (
              <Hint>载入中…</Hint>
            ) : !unknown.ok ? (
              <div className="py-2 text-sm text-warning">{unknown.error}</div>
            ) : allUnknown.length === 0 ? (
              <div className="py-2 text-sm text-success">✓ 当前在线共享内存里的传感器都已注册。</div>
            ) : !visible.length ? <Hint>没有匹配的传感器。</Hint> : (
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {["来源", "传感器标识", "原始名称", "当前值", ""].map(h => (
                      <th key={h}
                        className="border-b border-white/[0.04] px-2 py-2 text-left text-xs font-normal text-default-500">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(s => {
                    const prov = s.provider ?? "aida64";
                    const rowKey = `${prov}:${s.id}`;
                    return (
                      <tr key={rowKey} className="border-b border-white/[0.04] last:border-0">
                        <td className="px-2 py-2">
                          <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                            prov === "hwinfo"
                              ? "border-[#61afef]/40 bg-[#61afef]/12 text-[#61afef]"
                              : "border-[#98c379]/40 bg-[#98c379]/12 text-[#98c379]"
                          }`}>
                            {prov === "hwinfo" ? "HWiNFO64" : "AIDA64"}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <code className="rounded-md bg-[#27272a] px-1.5 py-0.5 font-jetbrains text-xs">{s.id}</code>
                        </td>
                        <td className="px-2 py-2">{s.label}</td>
                        <td className="px-2 py-2 text-right font-poppins tabular-nums">
                          {s.value}{s.unit ? ` ${s.unit}` : ""}
                        </td>
                        <td className="px-2 py-2">
                          {openForm === rowKey
                            ? <UnknownForm sensor={s} onDone={() => { setOpenForm(null); afterChange(); }} />
                            : (
                              <Btn size="sm" variant="secondary" className="bg-[#27272a]"
                                onPress={() => { setOpenForm(rowKey); }}>做成指标</Btn>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </Section>

      {editing && (
        <EditCustomModal
          metric={editing}
          metrics={shared.metrics || []}
          onClose={() => setEditing(null)}
          onSaved={async () => { setEditing(null); await afterChange(); }}
        />
      )}
    </Page>
  );
}

/** 编辑自定义指标弹窗（保留原路径，不影响已有版式绑定）。 */
function EditCustomModal({
  metric, metrics, onClose, onSaved,
}: {
  metric: ExtMetric;
  metrics: Metric[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const isFormula = Boolean(metric.formula);
  const [name, setName] = useState(metric.name);
  const [outKey, setOutKey] = useState((metric.out || "").replace(/^custom\./, ""));
  const [expr, setExpr] = useState(metric.formula || "");
  const [unit, setUnit] = useState(metric.unit || "");
  const [digits, setDigits] = useState(String(metric.digits ?? 0));
  const [naZero, setNaZero] = useState(Boolean(metric.na_zero));
  const [warnOp, setWarnOp] = useState<"" | ">=" | "<=">((metric.warn?.op as "" | ">=" | "<=") || "");
  const [warnVal, setWarnVal] = useState(metric.warn?.value != null ? String(metric.warn.value) : "");
  const [preview, setPreview] = useState<{ ok: boolean; value?: number | null; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const otherMetrics = metrics.filter(m => m.out && m.id !== metric.id);

  useEffect(() => {
    if (!isFormula) return;
    const trimmed = expr.trim();
    if (!trimmed) { setPreview(null); return; }
    const timer = setTimeout(async () => {
      try { setPreview(await api.previewFormula(trimmed)); }
      catch { setPreview(null); }
    }, 220);
    return () => clearTimeout(timer);
  }, [expr, isFormula]);

  const save = async () => {
    setBusy(true);
    try {
      const wn = warnVal.trim() !== "" ? Number(warnVal) : undefined;
      const rep = await api.updateCustomMetric({
        id: metric.id,
        name: name.trim(),
        ...(outKey.trim() ? { out_key: outKey.trim() } : {}),
        unit: unit.trim(),
        digits: Number(digits) || 0,
        ...(isFormula ? { expr: expr.trim() } : { na_zero: naZero }),
        warn_op: warnOp,
        ...(warnOp && wn !== undefined && Number.isFinite(wn) ? { warn_value: wn } : {}),
      });
      if (!rep.saved) {
        toast.danger("保存失败", { description: rep.error });
        return;
      }
      toast.success(`已更新「${name.trim()}」`, { timeout: 1800 });
      await onSaved();
    } catch (e) {
      toast.danger("保存失败", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen size="lg" onOpenChange={open => { if (!open) onClose(); }}>
      <ModalContent>
        <ModalHeader>编辑自定义指标 · {metric.out}</ModalHeader>
        <ModalBody className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Input className="min-w-[150px] flex-1" variant="bordered" size="sm" maxLength={30}
              label="名称" value={name} onValueChange={setName} />
            <Input className="min-w-[160px] flex-1 font-jetbrains" variant="bordered" size="sm" maxLength={36}
              label="路径 (custom.xxx)" startContent={<span className="text-xs text-default-500">custom.</span>}
              value={outKey} onValueChange={setOutKey} />
            <Input className="w-24" variant="bordered" size="sm" maxLength={12}
              label="单位" value={unit} onValueChange={setUnit} />
            <Input className="w-20" variant="bordered" size="sm" type="number" min={0} max={2}
              label="小数位" value={digits} onValueChange={setDigits} />
          </div>

          {isFormula && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input
                  aria-label="运算公式"
                  value={expr}
                  onChange={e => setExpr(e.target.value)}
                  className="h-9 flex-1 rounded-lg border border-white/10 bg-[#141820] px-3 font-jetbrains text-xs text-foreground outline-none focus:border-primary"
                />
                {preview?.ok && (
                  <span className="rounded-lg border border-[#56b6c2]/35 bg-[#56b6c2]/12 px-2.5 py-1 font-jetbrains text-xs font-semibold text-[#56b6c2] tabular-nums">
                    {preview.value != null ? `= ${preview.value.toFixed(Math.max(0, Math.min(2, Number(digits) || 0)))}` : "= 无读数"}
                  </span>
                )}
              </div>
              {preview && !preview.ok && <span className="text-xs text-danger">{preview.error}</span>}
              <div className="flex flex-wrap items-center gap-1.5">
                {OPS.map(op => (
                  <button key={op} type="button"
                    onClick={() => setExpr(prev => prev + (op.endsWith("(") ? op : ` ${op} `))}
                    className="h-6 min-w-6 cursor-pointer rounded-md border border-white/10 bg-[#202530] px-1.5 font-jetbrains text-xs text-default-300 hover:border-primary/50">
                    {op}
                  </button>
                ))}
                <select aria-label="插入指标" value=""
                  onChange={e => { if (e.target.value) setExpr(prev => `${prev}{${e.target.value}}`); }}
                  className="h-6 max-w-[200px] cursor-pointer rounded-md border border-white/10 bg-[#1a1f28] px-2 text-xs text-foreground outline-none">
                  <option value="">+ 插入指标…</option>
                  {otherMetrics.map(m => <option key={m.id} value={m.out!}>{m.name} ({m.out})</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="告警条件" value={warnOp} onChange={e => setWarnOp(e.target.value as "" | ">=" | "<=")}
              className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#1a1f28] px-2 text-xs text-foreground outline-none">
              <option value="">无告警阈值</option>
              <option value=">=">告警 ≥</option>
              <option value="<=">告警 ≤</option>
            </select>
            {warnOp && (
              <Input className="w-28" variant="bordered" size="sm" type="number"
                aria-label="告警阈值" placeholder="阈值" value={warnVal} onValueChange={setWarnVal} />
            )}
            {!isFormula && (
              <Checkbox isSelected={naZero} onValueChange={setNaZero} size="sm">
                <span className="text-xs text-color-desc">0 当无数据</span>
              </Checkbox>
            )}
          </div>
        </ModalBody>
        <ModalFooter>
          <Btn variant="secondary" onPress={onClose}>取消</Btn>
          <Btn isLoading={busy}
            isDisabled={!name.trim() || (isFormula && (!expr.trim() || (preview !== null && !preview.ok)))}
            onPress={save}>
            保存修改
          </Btn>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

/** 公式运算自定义指标编辑器：快捷模板 + 点选插入指标 + 实时试算结果 + 告警阈值。 */
function FormulaBuilder({ metrics, onCreated }: { metrics: Metric[]; onCreated: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [outKey, setOutKey] = useState("");
  const [expr, setExpr] = useState("");
  const [unit, setUnit] = useState("");
  const [digits, setDigits] = useState("1");
  const [warnOp, setWarnOp] = useState<"" | ">=" | "<=">("");
  const [warnVal, setWarnVal] = useState("");
  const [preview, setPreview] = useState<{ ok: boolean; value?: number | null; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const exprRef = useRef<HTMLInputElement>(null);

  const usableMetrics = metrics.filter(m => m.out);

  useEffect(() => {
    const trimmed = expr.trim();
    if (!trimmed) { setPreview(null); return; }
    const timer = setTimeout(async () => {
      try { setPreview(await api.previewFormula(trimmed)); }
      catch { setPreview(null); }
    }, 220);
    return () => clearTimeout(timer);
  }, [expr]);

  const insertToken = (tok: string) => {
    const el = exprRef.current;
    if (el && typeof el.selectionStart === "number") {
      const a = el.selectionStart, b = el.selectionEnd ?? a;
      const next = expr.slice(0, a) + tok + expr.slice(b);
      setExpr(next);
      requestAnimationFrame(() => {
        el.focus();
        el.setSelectionRange(a + tok.length, a + tok.length);
      });
    } else {
      setExpr(prev => (prev ? `${prev} ${tok}` : tok));
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const wn = warnVal.trim() !== "" ? Number(warnVal) : undefined;
      const rep = await api.addCustomMetric({
        provider: "formula",
        name: name.trim(),
        ...(outKey.trim() ? { out_key: outKey.trim() } : {}),
        expr: expr.trim(),
        unit: unit.trim(),
        digits: Number(digits) || 0,
        ...(warnOp && wn !== undefined && Number.isFinite(wn) ? { warn_op: warnOp, warn_value: wn } : {}),
      });
      if (!rep.saved) {
        toast.danger("创建失败", { description: rep.error });
        return;
      }
      toast.success(`已创建运算指标：${name.trim()}`, { timeout: 2200 });
      setName(""); setOutKey(""); setExpr(""); setUnit(""); setWarnOp(""); setWarnVal(""); setPreview(null);
      await onCreated();
    } catch (e) {
      toast.danger("创建失败", { description: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const shownPreview = preview?.ok
    ? (preview.value != null
      ? `= ${preview.value.toFixed(Math.max(0, Math.min(2, Number(digits) || 0)))}${unit ? (unit === "%" ? "%" : " " + unit) : ""}`
      : "= 无读数")
    : null;

  return (
    <div className="surface flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-color-desc">快捷公式</span>
        {FORMULA_PRESETS.map(p => (
          <button key={p.name} type="button"
            onClick={() => { setName(p.name); setOutKey(p.out_key); setExpr(p.expr); setUnit(p.unit); setDigits(p.digits); }}
            className="cursor-pointer rounded-full border border-white/10 bg-[#1a1f28] px-2.5 py-1 text-xs text-default-300 transition-colors hover:border-primary/60 hover:text-foreground">
            {p.name}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={exprRef}
          aria-label="运算公式"
          value={expr}
          onChange={e => setExpr(e.target.value)}
          placeholder="如 {cpu.power_w} + {gpu.power_w} 或 max({cpu.temp}, {gpu.temp})"
          className="h-9 min-w-[260px] flex-1 rounded-lg border border-white/10 bg-[#141820] px-3 font-jetbrains text-xs text-foreground outline-none focus:border-primary"
        />
        {shownPreview && (
          <span className="rounded-lg border border-[#56b6c2]/35 bg-[#56b6c2]/12 px-2.5 py-1.5 font-jetbrains text-xs font-semibold text-[#56b6c2] tabular-nums">
            {shownPreview}
          </span>
        )}
        {preview && !preview.ok && (
          <span className="text-xs text-danger">{preview.error}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {OPS.map(op => (
          <button key={op} type="button" onClick={() => insertToken(op.endsWith("(") ? op : ` ${op} `)}
            className="h-6 min-w-6 cursor-pointer rounded-md border border-white/10 bg-[#202530] px-1.5 font-jetbrains text-xs text-default-300 hover:border-primary/50 hover:text-foreground">
            {op}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-white/10" />
        <select aria-label="插入已有指标" value=""
          onChange={e => { if (e.target.value) insertToken(`{${e.target.value}}`); }}
          className="h-7 max-w-[220px] cursor-pointer rounded-md border border-white/10 bg-[#1a1f28] px-2 text-xs text-foreground outline-none">
          <option value="">+ 插入指标…</option>
          {usableMetrics.map(m => (
            <option key={m.id} value={m.out!}>{m.name} ({m.out})</option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-36" variant="bordered" size="sm" maxLength={30}
          aria-label="指标名称" placeholder="指标名称" value={name} onValueChange={setName} />
        <Input className="w-44 font-jetbrains" variant="bordered" size="sm" maxLength={36}
          aria-label="自定义路径名" placeholder="路径名 (可选)"
          startContent={<span className="text-xs text-default-500">custom.</span>}
          value={outKey} onValueChange={setOutKey} />
        <Input className="w-24" variant="bordered" size="sm" maxLength={12}
          aria-label="单位" placeholder="单位 (W/°C)" value={unit} onValueChange={setUnit} />
        <Input className="w-20" variant="bordered" size="sm" type="number" min={0} max={2}
          aria-label="小数位" placeholder="小数位" value={digits} onValueChange={setDigits} />
        <select aria-label="告警条件" value={warnOp} onChange={e => setWarnOp(e.target.value as "" | ">=" | "<=")}
          className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#1a1f28] px-2 text-xs text-foreground outline-none">
          <option value="">无告警阈值</option>
          <option value=">=">告警 ≥</option>
          <option value="<=">告警 ≤</option>
        </select>
        {warnOp && (
          <Input className="w-24" variant="bordered" size="sm" type="number"
            aria-label="告警阈值" placeholder="阈值" value={warnVal} onValueChange={setWarnVal} />
        )}
        <Btn size="sm" isLoading={busy}
          isDisabled={!name.trim() || !expr.trim() || (preview !== null && !preview.ok)}
          onPress={create}>
          <Plus size={14} />创建运算指标
        </Btn>
      </div>
    </div>
  );
}

function UnknownForm({ sensor, onDone }: { sensor: UnknownSensor; onDone: () => void }) {
  const [name, setName] = useState(sensor.label.slice(0, 30));
  const [outKey, setOutKey] = useState("");
  const [unit, setUnit] = useState(() => inferUnit(sensor).slice(0, 12));
  const [digits, setDigits] = useState(() => (sensor.value.includes(".") ? "1" : "0"));
  const [naZero, setNaZero] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const rep = await api.addCustomMetric({
        sensor_id: sensor.id,
        name,
        out_key: outKey.trim() || undefined,
        unit,
        digits: +digits || 0,
        na_zero: naZero,
        provider: sensor.provider ?? "aida64",
      });
      if (!rep.saved) setError(rep.error || "加入失败");
      else onDone();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Input className="w-36 font-poppins" variant="bordered" size="sm"
        maxLength={30} aria-label="名字" placeholder="名字" value={name} onValueChange={setName} />
      <Input className="w-40 font-mono" variant="bordered" size="sm"
        startContent={<span className="text-[11px] text-color-desc font-mono">custom.</span>}
        maxLength={40} aria-label="自定义路径" placeholder="路径(可空)" value={outKey} onValueChange={setOutKey} />
      <Input className="w-24 font-poppins" variant="bordered" size="sm"
        maxLength={12} aria-label="单位" placeholder="单位，如 °C" value={unit} onValueChange={setUnit} />
      <Input className="w-20 font-poppins" variant="bordered" size="sm" type="number"
        min={0} max={2} aria-label="小数位" placeholder="小数位" value={digits} onValueChange={setDigits} />
      <Checkbox isSelected={naZero} onValueChange={setNaZero} size="sm">
        <span className="text-xs text-color-desc">0 当无数据</span>
      </Checkbox>
      <Btn size="sm" isDisabled={busy || !name.trim() || !/^[0-2]$/.test(digits)} onPress={submit}>加入</Btn>
      <Btn size="sm" variant="ghost" onPress={onDone}>取消</Btn>
      {error && <span className="text-xs text-danger">{error}</span>}
    </span>
  );
}
