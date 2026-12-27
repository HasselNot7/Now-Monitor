import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/modal";
import { useState } from "react";
import { Search, Trash2, Plus } from "lucide-react";
import { api, fmt } from "../api";
import { toast } from "../lib/toast";
import type { Metric } from "../types";
import type { Shared } from "../shared";
import { Btn } from "../ui";

const filters = ["全部", "版式使用中", "无数据", "自定义"] as const;

export default function MetricsTablePage({ shared }: { shared: Shared }) {
  const { metrics, hw, check } = shared;
  const [pending, setPending] = useState<Metric | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("全部");
  const used = new Set(check?.referenced || []);
  const rows = (metrics ?? []).map(m => {
    const value = m.out?.split(".").reduce<unknown>((node, key) =>
      node && typeof node === "object" ? (node as Record<string, unknown>)[key] : null, hw);
    const source = hw?.sources?.[m.id];
    const candidate = m.sources?.aida64?.join(" ") || m.agg || m.sources?.winapi || "派生值";
    const inUse = used.has(m.out ?? m.id) || used.has(m.id);
    return {m, value, source, candidate, inUse};
  }).filter(({m, value, source, candidate, inUse}) => {
    const matches = [m.name, m.id, m.out, candidate, source].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    return matches && (filter === "全部" || (filter === "版式使用中" && inUse)
      || (filter === "无数据" && value == null && !source) || (filter === "自定义" && m.custom));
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
    <div className="page-head"><h1>指标总表</h1>
      <button className="button primary" onClick={() => shared.goto("custom")}><Plus size={16}/>注册指标</button>
    </div>
    <section className="surface data-list">
      <div className="filters">
        <label><Search size={16}/><input type="search" placeholder="搜索指标、路径或传感器 ID" aria-label="搜索指标"
          value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="tabs">{filters.map(f => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}</div>
        <span>{rows.length} 项</span>
      </div>
      <div className="table-wrap">
        <table aria-label="指标总表">
          <thead><tr>{["指标", "当前值", "实际来源", "用于版式", "候选传感器", "操作"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map(({m, value, source, candidate, inUse}) => <tr key={m.id}>
            <td>{m.name}{m.rate_untrusted && <span className="attention" title="速率单位需按本机标定"> *</span>}
              <code>{m.out || m.id}</code></td>
            <td>{m.out ? fmt(value, m) : "中间量"}</td>
            <td><code>{source || "无数据"}</code></td>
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
