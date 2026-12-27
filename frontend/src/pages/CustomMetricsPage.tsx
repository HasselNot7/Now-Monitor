import { Checkbox } from "@heroui/checkbox";
import { Input } from "@heroui/input";
import { useCallback, useEffect, useState } from "react";
import { Wand2, X, RefreshCw, Search } from "lucide-react";
import { api } from "../api";
import { toast } from "../lib/toast";
import type { Metric, UnknownSensor } from "../types";
import type { Shared } from "../shared";
import { Btn, Hint, Page, Section } from "../ui";

/** "未知传感器"一键做成指标 + 自定义指标管理。
 * 分发模型：新机器注册表是空的，所有导出的传感器都先落在"未知"里，用户自己挑。 */
export default function CustomMetricsPage({ shared }: { shared: Shared }) {
  const [unknown, setUnknown] = useState<{ ok: boolean; error?: string; unknown: UnknownSensor[] } | null>(null);
  const [openForm, setOpenForm] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [seeding, setSeeding] = useState(false);

  const reload = useCallback(async () => {
    try { setUnknown(await api.unknownSensors()); } catch { setUnknown({ok:false, unknown:[], error:"读取失败，请检查连接后重试"}); }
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
        toast.success(rep.added ? `已注册 ${rep.added} 个默认指标` : "默认指标集已都在了", {
          description: "编辑器的下拉和总表里立即可见", timeout: 2000,
        });
        await afterChange();
      }
    } catch (e) {
      toast.danger("加载失败", { description: String(e), timeout: 6000 });
    } finally {
      setSeeding(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm("确定删除该指标？引用此指标的模板可能无法使用。")) return;
    try {
      const result = await api.removeCustomMetric(id);
      if (!result.removed) return toast.danger("删除失败", {description: result.error});
      await afterChange();
    } catch { toast.danger("请求失败，请检查连接"); }
  };

  const visible = unknown?.unknown.filter(s => (s.id + " " + s.label).toLowerCase().includes(query.toLowerCase().trim())) ?? [];
  const customs = (shared.metrics || []).filter(m => m.custom);

  return (
    <Page title="自定义指标">
      <Section title="待注册传感器" divider={false}
        right={
          <Btn size="sm" isLoading={seeding} onPress={seedPreset}>
            <Wand2 size={15} />
            一键注册默认指标集
          </Btn>
        }>
        {customs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-color-desc">已注册 {customs.length} 个：</span>
            {customs.map((m: Metric) => (
              <div key={m.id}
                className="flex items-center gap-2 rounded-full border border-white/10 bg-[#1a1a1d] py-1 pl-3 pr-1.5">
                <span className="text-sm text-foreground">{m.name}</span>
                <span className="font-poppins text-xs text-default-500">{m.out}</span>
                <button
                  className="grid h-5 w-5 place-items-center rounded-full text-default-500 transition-colors hover:bg-danger/20 hover:text-danger"
                  title="删除这个自定义指标" onClick={() => remove(m.id)}>
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="surface data-list">
          <div className="filters">
            <label><Search size={16}/><input type="search" aria-label="搜索传感器" placeholder="搜索传感器 ID 或名称"
              value={query} onChange={e => setQuery(e.target.value)}/></label>
            <button className="button" onClick={reload}><RefreshCw size={14}/>重新扫描</button>
            <span>{visible.length} 项</span>
          </div><div className="table-wrap">
          {!unknown ? (
            <Hint>载入中…</Hint>
          ) : !unknown.ok ? (
            <div className="py-1 text-sm text-danger">{unknown.error}</div>
          ) : unknown.unknown.length === 0 ? (
            <div className="py-1 text-sm text-success">✓ 没有未知传感器。</div>
          ) : !visible.length ? <Hint>没有匹配的传感器。</Hint> : (
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {["传感器", "AIDA64 名称", "当前值", ""].map(h => (
                    <th key={h}
                      className="border-b border-white/[0.04] px-2 py-2 text-left text-xs font-normal text-default-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map(s => (
                  <tr key={s.id} className="border-b border-white/[0.04] last:border-0">
                    <td className="px-2 py-2">
                      <code className="rounded-md bg-[#27272a] px-1.5 py-0.5 font-jetbrains text-xs">{s.id}</code>
                    </td>
                    <td className="px-2 py-2">{s.label}</td>
                    <td className="px-2 py-2 text-right font-poppins tabular-nums">{s.value}</td>
                    <td className="px-2 py-2">
                      {openForm === s.id
                        ? <UnknownForm sensor={s} onDone={() => { setOpenForm(null); afterChange(); }} />
                        : (
                          <Btn size="sm" variant="secondary" className="bg-[#27272a]"
                            title="起个名字、填个单位，注册成可以在版式里用的指标"
                            onPress={() => { setOpenForm(s.id); }}>做成指标</Btn>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div></div>
      </Section>
    </Page>
  );
}

function UnknownForm({ sensor, onDone }: { sensor: UnknownSensor; onDone: () => void }) {
  const [name, setName] = useState(sensor.label);
  const [unit, setUnit] = useState("");
  const [digits, setDigits] = useState("0");
  const [naZero, setNaZero] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const rep = await api.addCustomMetric({
        sensor_id: sensor.id, name, unit, digits: +digits || 0, na_zero: naZero,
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
      <Input className="w-40 font-poppins" variant="bordered" size="sm"
        maxLength={30} aria-label="名字" placeholder="名字" value={name} onValueChange={setName} />
      <Input className="w-28 font-poppins" variant="bordered" size="sm"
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
