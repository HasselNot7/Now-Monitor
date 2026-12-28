import { Accordion, AccordionItem } from "@heroui/accordion";
import { Checkbox } from "@heroui/checkbox";
import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { MetricInsert } from "../controls/MetricInsert";
import type {
  AlertbarWidget, AlertRule, CardItem, CardsWidget, ChipsWidget, CurveAnchor, CurvePoint, CurveWidget, HtmlWidget, Metric, MetricRef,
  MultisparkWidget, StackbarWidget, TableRow, TableWidget, TextWidget, ValueWidget, WidgetsMeta,
} from "../../types";
import { Btn, CARD_CLS, FieldLabel, Hint, SubTitle, TSwitch } from "../../ui";
import { ColorInput, MetricSelect, MiniBtn, outPaths, TF } from "../controls/FieldPrimitives";
import { GroupDefEditor, GroupSepEditor } from "../controls/GroupDefEditor";
import { iconLabel, MappingList } from "../controls/MappingList";

const GROUP_TITLES: Record<string, string> = {
  cpu: "CPU", gpu: "显卡", ram: "内存", net: "网络", misc: "主板 / 其他", custom: "自定义",
};

function CardEditor({ w, card, index, metrics, meta, onChange, compact }: {
  w: CardsWidget;
  card: CardItem;
  index: number;
  metrics: Metric[];
  meta: WidgetsMeta | null;
  onChange: () => void;
  compact?: boolean;
}) {
  const move = (d: number) => {
    const j = index + d;
    if (j < 0 || j >= w.items.length) return;
    [w.items[index], w.items[j]] = [w.items[j], w.items[index]];
    onChange();
  };
  const icons = meta?.icons ?? [];
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className={`${CARD_CLS} rounded-2xl p-4`}>
      <div className="mb-3 flex items-center justify-between gap-1">
        <b className="text-[15px] font-bold text-foreground">卡 {index + 1}</b>
        <div className="flex items-center gap-0.5">
          <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="前移"
            isDisabled={index === 0} onPress={() => move(-1)}><ChevronUp size={14} /></Btn>
          <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="后移"
            isDisabled={index === w.items.length - 1} onPress={() => move(1)}><ChevronDown size={14} /></Btn>
          <Btn variant="ghost" className="h-7 min-w-0 px-2 text-xs text-default-500 hover:text-danger"
            isDisabled={w.items.length === 1}
            onPress={() => { w.items.splice(index, 1); w.cols = Math.min(w.cols ?? 4, w.items.length); onChange(); }}>
            删卡
          </Btn>
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldLabel>标题</FieldLabel>
            <TF
              aria-label="卡片标题"
              defaultValue={card.label ?? ""} className="w-full font-poppins"
              onChange={v => { card.label = v; onChange(); }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <FieldLabel>图标</FieldLabel>
            <select aria-label="卡片图标" value={card.icon ?? ""}
              onChange={e => { if (e.target.value) card.icon = e.target.value; else delete card.icon; onChange(); }}
              className="h-10 cursor-pointer rounded-xl border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
              <option value="">无</option>
              {icons.map(n => <option key={n} value={n}>{iconLabel(n)}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldLabel>进度条</FieldLabel>
            <MetricSelect metrics={metrics} value={card.bar} compact onChange={
              v => { if (v) card.bar = v; else delete card.bar; onChange(); }} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldLabel>进度条上限（留空自动）</FieldLabel>
            <TF type="number" aria-label="进度条上限" placeholder="自动"
              defaultValue={card.bar_full == null ? "" : String(card.bar_full)}
              onChange={v => {
                const n = Number(v);
                if (!v.trim() || !Number.isFinite(n) || n <= 0) delete card.bar_full;
                else card.bar_full = n;
                onChange();
              }} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <FieldLabel>迷你曲线</FieldLabel>
          <MetricSelect metrics={metrics} value={card.spark} compact onChange={
            v => { if (v) card.spark = v; else delete card.spark; onChange(); }} />
        </div>

        <GroupDefEditor value={card.value} onInit={g => { card.value = g; }}
          title="大数字（右上）" allowLabel={false} metrics={metrics} onChange={onChange} compact={compact} />
        <GroupSepEditor value={card.value} onInit={g => { card.value = g; }}
          onChange={onChange} compact={compact} />
        <GroupDefEditor value={card.sub} onInit={g => { card.sub = g; }}
          title="小字（下方一行）" allowLabel metrics={metrics} onChange={onChange} compact={compact} />
      </div>
    </div>
  );
}

export function CardsEditor({ w, metrics, meta, onChange, compact }: {
  w: CardsWidget; metrics: Metric[]; meta: WidgetsMeta | null; onChange: () => void; compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {w.items.map((c, i) => (
        <CardEditor key={c.key ?? i} w={w} card={c} index={i} metrics={metrics} meta={meta} onChange={onChange} compact={compact} />
      ))}
      <MiniBtn onClick={() => {
        const first = outPaths(metrics)[0];
        const keys = new Set(w.items.map(c => c.key));
        let n = 1;
        while (keys.has(`card${n}`)) n += 1;
        w.items.push({
          key: `card${n}`, label: "新卡片", icon: "cpu", bar: first, spark: first,
          value: { metrics: [first] }, sub: { sep: " · ", metrics: [] },
        });
        onChange();
      }}>+ 加一张卡</MiniBtn>
    </div>
  );
}

export function ChipsEditor({ w, metrics, onChange }: {
  w: ChipsWidget; metrics: Metric[]; onChange: () => void;
}) {
  const items = w.items || [];
  const inChips = new Set(items);
  const byPrefix = new Map<string, string[]>();
  for (const p of outPaths(metrics)) {
    const prefix = p.split(".")[0];
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix)!.push(p);
  }
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    w.items = next;
    onChange();
  };
  const tiny = "h-6 min-w-0 w-6 px-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <FieldLabel>已选指标（{items.length} · 可调序）</FieldLabel>
        {items.length ? (
          <div className="flex flex-wrap gap-1.5">
            {items.map((p, i) => {
              const name = metrics.find(x => x.out === p)?.name || p;
              return (
                <span key={p}
                  className="flex items-center gap-0.5 rounded-lg border border-primary/40 bg-primary/15 py-0.5 pr-0.5 pl-2 text-xs text-foreground">
                  {name}
                  <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="前移"
                    onPress={() => move(i, -1)}><ChevronUp size={12} /></Btn>
                  <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="后移"
                    onPress={() => move(i, 1)}><ChevronDown size={12} /></Btn>
                  <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="移除"
                    onPress={() => { w.items = items.filter((_, j) => j !== i); onChange(); }}><X size={12} /></Btn>
                </span>
              );
            })}
          </div>
        ) : (
          <Hint className="text-xs">从下方分组勾选要显示的指标。</Hint>
        )}
      </div>
      <Accordion
        selectionMode="multiple"
        variant="splitted"
        className="px-0 shadow-none"
        defaultSelectedKeys={[...byPrefix].filter(([, paths]) => paths.some(p => inChips.has(p))).map(([k]) => k)}
      >
        {[...byPrefix].map(([prefix, paths]) => {
          const checkedCount = paths.filter(p => inChips.has(p)).length;
          return (
            <AccordionItem
              key={prefix}
              aria-label={GROUP_TITLES[prefix] || prefix}
              className="mb-2 rounded-xl border border-white/[0.04] bg-[#1a1a1d] px-4 last:mb-0"
              title={
                <span className="text-sm font-medium">
                  {GROUP_TITLES[prefix] || prefix.toUpperCase()}
                  <span className="ml-2 text-xs text-default-500">{checkedCount} 项</span>
                </span>
              }
            >
              <div className="flex flex-col gap-1 pb-2">
                {paths.map(p => {
                  const m = metrics.find(x => x.out === p);
                  return (
                    <Checkbox
                      key={p}
                      className="w-full rounded-lg px-2 py-2.5 hover:bg-white/[0.05]"
                      isSelected={inChips.has(p)}
                      onValueChange={checked => {
                        w.items = (w.items || []).filter(x => x !== p);
                        if (checked) w.items.push(p);
                        onChange();
                      }}
                    >
                      <span className="flex w-full min-w-0 items-center justify-between gap-3">
                        <span className="truncate text-sm">{m?.name ?? p}</span>
                        <span className="shrink-0 font-jetbrains text-xs text-default-400">{p}</span>
                      </span>
                    </Checkbox>
                  );
                })}
              </div>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}

export function TextEditor({ w, metrics, onChange, compact }: {
  w: TextWidget; metrics: Metric[]; onChange: () => void; compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <MetricInsert label="正文" value={w.text ?? ""} metrics={metrics}
        onChange={v => { w.text = v; onChange(); }} />
      <div className="flex flex-col gap-1.5">
        <FieldLabel>字号</FieldLabel>
        <TF
          aria-label="字号" type="number"
          defaultValue={String(w.size ?? 19)} className={compact ? "w-full font-poppins" : "w-24 font-poppins"}
          onChange={v => { w.size = +v || 19; onChange(); }}
        />
      </div>
    </div>
  );
}

export function ValueEditor({ w, metrics, onChange, compact }: {
  w: ValueWidget; metrics: Metric[]; onChange: () => void; compact?: boolean;
}) {
  if (!w.metrics || typeof w.metrics !== "object" || !Array.isArray(w.metrics.metrics)) {
    w.metrics = { metrics: [] };
  }
  return (
    <div className="flex flex-col gap-4">
      <GroupDefEditor value={w.metrics} onInit={g => { w.metrics = g; }}
        title="数值（可多项）" allowLabel metrics={metrics} onChange={onChange} compact={compact} />
      <div className="flex items-center justify-between gap-4">
        <span className="text-[15px] font-medium text-foreground">每项带名字</span>
        <TSwitch size="lg" aria-label="每项带名字" isSelected={!!w.show_name}
          onChange={b => { if (b) w.show_name = true; else delete w.show_name; onChange(); }} />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldLabel>字号</FieldLabel>
        <TF type="number" className="w-full" defaultValue={String(w.size ?? 19)}
          onChange={v => { w.size = +v || 19; onChange(); }} />
      </div>
    </div>
  );
}

export function StackbarEditor({ w, metrics, onChange }: {
  w: StackbarWidget; metrics: Metric[]; onChange: () => void;
}) {
  if (!w.metrics || typeof w.metrics !== "object" || !Array.isArray(w.metrics.metrics)) {
    w.metrics = { metrics: [] };
  }
  const rawList = w.metrics.metrics;
  const toObj = (idx: number): MetricRef => {
    const cur = rawList[idx];
    if (typeof cur === "string") {
      const obj: MetricRef = { metric: cur };
      rawList[idx] = obj;
      return obj;
    }
    return cur;
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rawList.length) return;
    [rawList[i], rawList[j]] = [rawList[j], rawList[i]];
    onChange();
  };
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SubTitle>堆叠段（{rawList.length} · 独立配色）</SubTitle>
        <Btn size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg px-2 text-xs"
          onPress={() => {
            const ps = outPaths(metrics);
            const used = new Set(rawList.map(r => (typeof r === "string" ? r : r.metric)));
            const pick = ps.find(p => !used.has(p)) ?? ps[0];
            if (pick) { rawList.push({ metric: pick }); onChange(); }
          }}><Plus size={13} className="mr-1" />加分段</Btn>
      </div>
      {rawList.map((entry, i) => {
        const obj = typeof entry === "string" ? { metric: entry } : entry;
        return (
          <div key={i} className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-default-500">段 {i + 1}</span>
              <div className="ml-auto flex items-center gap-1">
                <ColorInput value={obj.color || ""} onChange={v => {
                  const target = toObj(i);
                  if (v) target.color = v; else delete target.color;
                  onChange();
                }} />
                <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="上移"
                  isDisabled={i === 0} onPress={() => move(i, -1)}><ChevronUp size={14} /></Btn>
                <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="下移"
                  isDisabled={i === rawList.length - 1} onPress={() => move(i, 1)}><ChevronDown size={14} /></Btn>
                <Btn isIconOnly size="sm" variant="danger" className={tiny} title="移除分段"
                  isDisabled={rawList.length <= 1}
                  onPress={() => { rawList.splice(i, 1); onChange(); }}><X size={14} /></Btn>
              </div>
            </div>
            <MetricSelect metrics={metrics} value={obj.metric} allowEmpty={false} compact
              onChange={v => {
                if (!v) return;
                if (typeof rawList[i] === "string") rawList[i] = v;
                else rawList[i].metric = v;
                onChange();
              }} />
          </div>
        );
      })}
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldLabel>条粗 px</FieldLabel>
        <TF type="number" className="w-full" defaultValue={String(w.height ?? 12)}
          onChange={v => { w.height = +v || 12; onChange(); }} />
      </div>
    </div>
  );
}

export function MultisparkEditor({ w, metrics, onChange }: {
  w: MultisparkWidget; metrics: Metric[]; onChange: () => void;
}) {
  if (!w.metrics || typeof w.metrics !== "object" || !Array.isArray(w.metrics.metrics)) {
    w.metrics = { metrics: [] };
  }
  const rawList = w.metrics.metrics;
  const toObj = (idx: number): MetricRef => {
    const cur = rawList[idx];
    if (typeof cur === "string") {
      const obj: MetricRef = { metric: cur };
      rawList[idx] = obj;
      return obj;
    }
    return cur;
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rawList.length) return;
    [rawList[i], rawList[j]] = [rawList[j], rawList[i]];
    onChange();
  };
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SubTitle>曲线系列（{rawList.length}）</SubTitle>
        <Btn size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg px-2 text-xs"
          isDisabled={rawList.length >= 6}
          onPress={() => {
            const ps = outPaths(metrics);
            const used = new Set(rawList.map(r => (typeof r === "string" ? r : r.metric)));
            const pick = ps.find(p => !used.has(p)) ?? ps[0];
            if (pick) { rawList.push({ metric: pick }); onChange(); }
          }}><Plus size={13} className="mr-1" />加曲线</Btn>
      </div>
      <Hint className="text-xs">
        每条曲线可独立自定义颜色、图例名与 Y 轴上下限（留空则沿用上方组件量程）；镜像模式取前 2 条（上 / 下）。
      </Hint>
      {rawList.map((entry, i) => {
        const obj = typeof entry === "string" ? { metric: entry } : entry;
        return (
          <div key={i} className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-default-500">
                {w.mode === "mirror" ? (i === 0 ? "上曲线" : i === 1 ? "下曲线" : `曲线 ${i + 1}`) : `曲线 ${i + 1}`}
              </span>
              <div className="ml-auto flex items-center gap-1">
                <ColorInput value={obj.color || ""} onChange={v => {
                  const target = toObj(i);
                  if (v) target.color = v; else delete target.color;
                  onChange();
                }} />
                <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="上移"
                  isDisabled={i === 0} onPress={() => move(i, -1)}><ChevronUp size={14} /></Btn>
                <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="下移"
                  isDisabled={i === rawList.length - 1} onPress={() => move(i, 1)}><ChevronDown size={14} /></Btn>
                <Btn isIconOnly size="sm" variant="danger" className={tiny} title="删除曲线"
                  isDisabled={rawList.length <= 1}
                  onPress={() => { rawList.splice(i, 1); onChange(); }}><X size={14} /></Btn>
              </div>
            </div>
            <MetricSelect metrics={metrics} value={obj.metric} allowEmpty={false} compact
              onChange={v => {
                if (!v) return;
                if (typeof rawList[i] === "string") rawList[i] = v;
                else rawList[i].metric = v;
                onChange();
              }} />
            <div className="grid grid-cols-[1.2fr_1fr_1fr] gap-1.5">
              <TF aria-label="图例名称" placeholder="图例名（可空）"
                defaultValue={obj.label ?? ""}
                onChange={v => {
                  const target = toObj(i);
                  if (v.trim()) target.label = v; else delete target.label;
                  onChange();
                }} />
              <TF type="number" aria-label="Y 轴下限" placeholder="下限"
                defaultValue={obj.min == null ? "" : String(obj.min)}
                onChange={v => {
                  const target = toObj(i);
                  if (!v.trim()) { delete target.min; onChange(); return; }
                  const n = Number(v);
                  if (Number.isFinite(n)) { target.min = n; onChange(); }
                }} />
              <TF type="number" aria-label="Y 轴上限" placeholder="上限"
                defaultValue={obj.ceiling == null ? "" : String(obj.ceiling)}
                onChange={v => {
                  const target = toObj(i);
                  if (!v.trim()) { delete target.ceiling; onChange(); return; }
                  const n = Number(v);
                  if (Number.isFinite(n) && n >= 0) { target.ceiling = n; onChange(); }
                }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** 告警状态条自定义规则编辑器：任意增删改条件（指标 + 算子 + 阈值 + 级别 + 自定义文案）。 */
export function AlertbarEditor({ w, metrics, meta, onChange }: {
  w: AlertbarWidget; metrics: Metric[]; meta: WidgetsMeta | null; onChange: () => void;
}) {
  const rules = Array.isArray(w.items) ? w.items : [];
  const ops = meta?.mapping_ops ?? [
    { id: ">=", label: "≥ 阈值（含）", needs_value: true },
    { id: "<=", label: "≤ 阈值（含）", needs_value: true },
    { id: "zero", label: "= 0（零）", needs_value: false },
    { id: "nonzero", label: "≠ 0（非零）", needs_value: false },
  ];
  const commit = (next: AlertRule[]) => {
    if (next.length) w.items = next;
    else delete w.items;
    onChange();
  };
  const patch = (i: number, p: Partial<AlertRule>) =>
    commit(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rules.length) return;
    const next = rules.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const addRule = () => {
    const paths = outPaths(metrics);
    const first = paths.includes("cpu.temp") ? "cpu.temp" : (paths[0] || "cpu.usage");
    commit([...rules, { metric: first, op: ">=", value: 85, level: "high" }]);
  };
  const needsValue = (op: string) => ops.find(o => o.id === op)?.needs_value ?? true;
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SubTitle>自定义告警规则（{rules.length}）</SubTitle>
        <Btn size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg px-2 text-xs"
          title="添加一条自定义触发条件" onPress={addRule}><Plus size={13} className="mr-1" />加规则</Btn>
      </div>
      {!rules.length && (
        <Hint className="text-xs">
          暂未添加自定义规则；开启下方「同时巡检默认阈值与断连」时会自动监测所有注册表 warn 阈值与 AIDA64 状态。
        </Hint>
      )}
      {rules.map((r, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-2.5">
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <MetricSelect metrics={metrics} value={r.metric} allowEmpty={false} compact
                onChange={v => { if (v) patch(i, { metric: v }); }} />
            </div>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="上移"
              onPress={() => move(i, -1)}><ChevronUp size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="下移"
              onPress={() => move(i, 1)}><ChevronDown size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="danger" className={tiny} title="删除规则"
              onPress={() => commit(rules.filter((_, j) => j !== i))}><X size={14} /></Btn>
          </div>
          <div className="flex items-center gap-1.5">
            <select aria-label="触发条件" value={r.op}
              onChange={e => {
                const op = e.target.value as AlertRule["op"];
                patch(i, needsValue(op) ? { op, value: r.value ?? 80 } : { op, value: undefined });
              }}
              className="h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
              {ops.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            {needsValue(r.op) && (
              <TF type="number" step="any" aria-label="阈值" className="w-20"
                defaultValue={r.value === undefined ? "" : String(r.value)}
                onChange={v => patch(i, { value: v === "" || !Number.isFinite(+v) ? undefined : +v })} />
            )}
            <select aria-label="告警级别" value={r.level ?? "high"}
              onChange={e => patch(i, { level: e.target.value as "high" | "warn" })}
              className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
              <option value="high">危险红</option>
              <option value="warn">警告黄</option>
            </select>
          </div>
          <TF aria-label="自定义播报文案" placeholder="自定义文案（留空自动用指标名，如：推流掉速）"
            className="w-full font-poppins"
            defaultValue={r.message ?? ""}
            onChange={v => patch(i, { message: v || undefined })} />
        </div>
      ))}
    </div>
  );
}

export function TableEditor({ w, metrics, meta, onChange }: {
  w: TableWidget; metrics: Metric[]; meta: WidgetsMeta | null; onChange: () => void;
}) {
  if (!Array.isArray(w.items)) w.items = [];
  const rows = w.items;
  const commit = (next: TableRow[]) => { w.items = next; onChange(); };
  const patch = (i: number, p: Partial<TableRow>) =>
    commit(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const addRow = () => {
    const first = outPaths(metrics)[0];
    commit([...rows, {
      key: `r${Date.now() % 100000}`, label: "新行", metric: first,
      value: { metrics: [first] }, bar: first,
    }]);
  };
  // 优先读顶层共享字典（meta.mapping_ops / meta.icons），不再耦合 dynicon 内部 schema
  const legacyMap = meta?.widgets["dynicon"]?.props_schema?.find(p => p.type === "mapping");
  const ops = meta?.mapping_ops ?? legacyMap?.ops ?? [];
  const icons = meta?.icons ?? legacyMap?.icons ?? [];
  const cols = w.cols ?? ["label", "value", "bar"];
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SubTitle>行（{rows.length}）</SubTitle>
        <Btn size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg px-2 text-xs"
          title="在末尾加一行" onPress={addRow}><Plus size={13} className="mr-1" />加一行</Btn>
      </div>
      {!rows.length && <Hint className="text-sm">还没有行 —— 表格至少要一行才有东西画。</Hint>}
      {rows.map((row, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-black/25 p-2">
          <div className="flex items-center gap-1.5">
            <TF className="min-w-0 flex-1 font-poppins" title={`行 key：${row.key}（渲染按它索引单元格）`}
              placeholder="行名" defaultValue={row.label ?? ""}
              onChange={v => patch(i, { label: v || undefined })} />
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="上移"
              onPress={() => move(i, -1)}><ChevronUp size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="下移"
              onPress={() => move(i, 1)}><ChevronDown size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="danger" className={tiny} title="删除这行"
              onPress={() => commit(rows.filter((_, j) => j !== i))}><X size={14} /></Btn>
          </div>
          {cols.includes("value") && (
            <GroupDefEditor value={row.value} onInit={g => { row.value = g; }}
              title="数值列" allowLabel metrics={metrics} onChange={onChange} compact />
          )}
          {cols.includes("bar") && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <FieldLabel>条列指标（量程与告警色取注册表）</FieldLabel>
              <MetricSelect metrics={metrics} value={row.bar} compact
                onChange={v => patch(i, { bar: v || undefined })} />
            </div>
          )}
          {(cols.includes("light") || cols.includes("icon")) && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <FieldLabel>{cols.includes("icon") ? "状态指标（灯 / 图标列共用）" : "状态灯指标"}</FieldLabel>
              <MetricSelect metrics={metrics} value={row.metric} compact
                onChange={v => patch(i, { metric: v || undefined })} />
            </div>
          )}
          {cols.includes("icon") && (
            <MappingList label="状态图标映射（自上而下首个命中；全不命中 = 该格留空）"
              rows={Array.isArray(row.mapping) ? row.mapping : []}
              ops={ops} icons={icons}
              metric={metrics.find(x => x.out === row.metric)}
              commit={next => patch(i, { mapping: next.length ? next : undefined })}
              emptyHint="还没有映射行 —— 这一格的图标列会是空的。" />
          )}
        </div>
      ))}
    </div>
  );
}

const CURVE_PRESETS: { name: string; points: CurveAnchor[]; smooth: boolean; closed?: boolean }[] = [
  {
    name: "S 曲线",
    points: [
      { x: 0.04, y: 0.84, out: [0.16, 0], mode: "smooth" },
      { x: 0.36, y: 0.16, in: [-0.15, 0], out: [0.15, 0], mode: "smooth" },
      { x: 0.66, y: 0.84, in: [-0.15, 0], out: [0.15, 0], mode: "smooth" },
      { x: 0.96, y: 0.16, in: [-0.16, 0], mode: "smooth" },
    ],
    smooth: true,
  },
  {
    name: "圆弧",
    points: [
      { x: 0.04, y: 0.88, out: [0.18, -0.58], mode: "smooth" },
      { x: 0.5, y: 0.12, in: [-0.2, 0], out: [0.2, 0], mode: "smooth" },
      { x: 0.96, y: 0.88, in: [-0.18, -0.58], mode: "smooth" },
    ],
    smooth: true,
  },
  {
    name: "L 引导线",
    points: [
      { x: 0.04, y: 0.88, mode: "corner" },
      { x: 0.32, y: 0.18, mode: "corner" },
      { x: 0.96, y: 0.18, mode: "corner" },
    ],
    smooth: true,
  },
  {
    name: "波浪线",
    points: [
      { x: 0.02, y: 0.5, out: [0.08, -0.35], mode: "smooth" },
      { x: 0.26, y: 0.16, in: [-0.09, 0], out: [0.09, 0], mode: "smooth" },
      { x: 0.5, y: 0.84, in: [-0.09, 0], out: [0.09, 0], mode: "smooth" },
      { x: 0.74, y: 0.16, in: [-0.09, 0], out: [0.09, 0], mode: "smooth" },
      { x: 0.98, y: 0.5, in: [-0.08, -0.35], mode: "smooth" },
    ],
    smooth: true,
  },
  {
    name: "闭合椭圆",
    points: [
      { x: 0.5, y: 0.06, in: [-0.25, 0], out: [0.25, 0], mode: "smooth" },
      { x: 0.94, y: 0.5, in: [0, -0.25], out: [0, 0.25], mode: "smooth" },
      { x: 0.5, y: 0.94, in: [0.25, 0], out: [-0.25, 0], mode: "smooth" },
      { x: 0.06, y: 0.5, in: [0, 0.25], out: [0, -0.25], mode: "smooth" },
    ],
    smooth: true,
    closed: true,
  },
];

function asCurveAnchors(raw?: CurvePoint[]): CurveAnchor[] {
  if (!Array.isArray(raw) || raw.length < 2) {
    return CURVE_PRESETS[0].points.map(p => ({ ...p, in: p.in ? [...p.in] : undefined, out: p.out ? [...p.out] : undefined }));
  }
  return raw.map((p): CurveAnchor => Array.isArray(p)
    ? { x: p[0], y: p[1], mode: "smooth" }
    : {
      x: p.x,
      y: p.y,
      ...(p.in ? { in: [p.in[0], p.in[1]] as [number, number] } : {}),
      ...(p.out ? { out: [p.out[0], p.out[1]] as [number, number] } : {}),
      mode: p.mode ?? ((p.in || p.out) ? "smooth" : "corner"),
    });
}

export function CurveEditor({ w, onChange }: { w: CurveWidget; onChange: () => void }) {
  const anchors = asCurveAnchors(w.points);
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <SubTitle>贝塞尔锚点与预设</SubTitle>
        <span className="text-[11px] text-color-desc">{anchors.length} 个锚点</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {CURVE_PRESETS.map(pr => (
          <MiniBtn key={pr.name} onClick={() => {
            w.points = pr.points.map(p => ({
              x: p.x, y: p.y,
              ...(p.in ? { in: [p.in[0], p.in[1]] as [number, number] } : {}),
              ...(p.out ? { out: [p.out[0], p.out[1]] as [number, number] } : {}),
              mode: p.mode,
            }));
            w.smooth = pr.smooth;
            w.closed = !!pr.closed;
            onChange();
          }}>{pr.name}</MiniBtn>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <MiniBtn title="左右镜像翻转（含切线手柄）" onClick={() => {
          w.points = anchors.map(a => ({
            x: r4(1 - a.x), y: a.y,
            ...(a.in ? { in: [r4(-a.in[0]), a.in[1]] as [number, number] } : {}),
            ...(a.out ? { out: [r4(-a.out[0]), a.out[1]] as [number, number] } : {}),
            mode: a.mode,
          }));
          onChange();
        }}>水平翻转</MiniBtn>
        <MiniBtn title="上下镜像翻转（含切线手柄）" onClick={() => {
          w.points = anchors.map(a => ({
            x: a.x, y: r4(1 - a.y),
            ...(a.in ? { in: [a.in[0], r4(-a.in[1])] as [number, number] } : {}),
            ...(a.out ? { out: [a.out[0], r4(-a.out[1])] as [number, number] } : {}),
            mode: a.mode,
          }));
          onChange();
        }}>垂直翻转</MiniBtn>
        <MiniBtn title="对调起点与终点（箭头与手柄方向反转）" onClick={() => {
          w.points = [...anchors].reverse().map(a => ({
            x: a.x, y: a.y,
            ...(a.out ? { in: [a.out[0], a.out[1]] as [number, number] } : {}),
            ...(a.in ? { out: [a.in[0], a.in[1]] as [number, number] } : {}),
            mode: a.mode,
          }));
          onChange();
        }}>反转方向</MiniBtn>
        <MiniBtn title="为全部锚点自动生成平滑贝塞尔切线" onClick={() => {
          const n = anchors.length;
          const closed = !!w.closed;
          const at = (i: number) => closed ? anchors[(i + n) % n] : anchors[Math.max(0, Math.min(n - 1, i))];
          w.smooth = true;
          w.points = anchors.map((a, i) => {
            const p0 = at(i - 1), p2 = at(i + 1);
            const dx = r4((p2.x - p0.x) / 6), dy = r4((p2.y - p0.y) / 6);
            return {
              x: a.x, y: a.y,
              ...((closed || i > 0) ? { in: [-dx, -dy] as [number, number] } : {}),
              ...((closed || i < n - 1) ? { out: [dx, dy] as [number, number] } : {}),
              mode: "smooth",
            };
          });
          onChange();
        }}>全部平滑</MiniBtn>
        <MiniBtn title="移除所有切线手柄，转为尖角折线" onClick={() => {
          w.points = anchors.map(a => ({ x: a.x, y: a.y, mode: "corner" }));
          onChange();
        }}>全部尖角</MiniBtn>
      </div>
      <Hint>
        PS 钢笔操作：按 <b>C</b> 或底栏画笔进入绘制（单击尖角 · 按住拖拽拉弧线 · 点击起点闭合）。选中曲线后可直接拖动锚点、拉动切线手柄（Alt 折断）、点击路径插点、双击锚点切换平滑/尖角、Delete 删点。
      </Hint>
    </div>
  );
}

const HTML_SNIPPETS: { name: string; title: string; html: string; w: number; h: number }[] = [
  {
    name: "动态圆环",
    title: "canvas 画的动态圆环，每秒跟着值转",
    w: 160, h: 160,
    html: `<canvas id="c" style="width:100%;height:100%;object-fit:contain" width="160" height="160"></canvas>
<script>
const cv = HWOB.root.querySelector('#c'), g = cv.getContext('2d');
const draw = () => {
  const v = Math.max(0, Math.min(100, HWOB.get('cpu.usage') ?? 0));
  g.clearRect(0, 0, 160, 160);
  g.lineWidth = 12; g.lineCap = 'round';
  g.strokeStyle = '#2e3440';
  g.beginPath(); g.arc(80, 80, 62, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#a3be8c';
  g.beginPath(); g.arc(80, 80, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v / 100); g.stroke();
  g.fillStyle = '#eceff4'; g.font = '700 26px monospace'; g.textAlign = 'center';
  g.fillText(HWOB.text('cpu.usage'), 80, 90);
};
HWOB.onTick(draw); draw();
</script>`,
  },
  {
    name: "60 秒曲线",
    title: "最近 60 秒的走势曲线",
    w: 360, h: 120,
    html: `<canvas id="c" style="width:100%;height:100%" width="360" height="120"></canvas>
<script>
const cv = HWOB.root.querySelector('#c'), g = cv.getContext('2d');
const N = 60;
const draw = () => {
  const h = HWOB.history('cpu.usage', N);
  g.clearRect(0, 0, 360, 120);
  g.strokeStyle = '#2e3440';
  for (let y = 0; y <= 120; y += 30) { g.beginPath(); g.moveTo(0, y); g.lineTo(360, y); g.stroke(); }
  g.strokeStyle = '#88c0d0'; g.lineWidth = 2; g.beginPath();
  for (let i = 0; i < h.length; i++) {
    if (h[i] == null) continue;
    const x = 2 + (N - h.length + i) * (356 / (N - 1)), y = 115 - Math.min(1, h[i] / 100) * 105;
    if (i === 0 || h[i - 1] == null) g.moveTo(x - 2, y);
    g.lineTo(x, y);
  }
  g.stroke();
};
HWOB.onTick(draw);
</script>`,
  },
];

export function HtmlEditor({ w, onChange, metrics, canvas }: { canvas:{w:number;h:number}; w: HtmlWidget; onChange: () => void; metrics: Metric[] }) {
  return (
    <div className="flex flex-col gap-2">
      <MetricInsert html label="自定义 HTML" value={w.html ?? ""} metrics={metrics}
        onChange={v => { w.html = v; onChange(); }} />
      <div className="flex flex-wrap gap-2">
        {HTML_SNIPPETS.map(s => (
          <MiniBtn key={s.name} title={s.title} onClick={() => {
            const oldWidth=w.w ?? 300, oldHeight=w.h ?? 60;
            w.html = s.html;
            const ratio = Math.min(1,canvas.w/s.w,canvas.h/s.h);
            w.w = Math.round(s.w*ratio);
            w.h = Math.round(s.h*ratio);
            w.x = Math.min(canvas.w-w.w, Math.max(0,Math.round((w.x ?? 0)+((oldWidth-w.w)/2))));
            w.y = Math.min(canvas.h-w.h, Math.max(0,Math.round((w.y ?? 0)+((oldHeight-w.h)/2))));
            onChange();
          }}>示例：{s.name}</MiniBtn>
        ))}
      </div>
      <details className="studio-hint">
        <summary>脚本用法与数据更新</summary>
        正文中的指标每秒更新。将光标放进 &lt;script&gt;，点击「插入指标」可选择读数、带单位文字或历史序列。
        用 HWOB.onTick(draw) 每秒重绘，HWOB.root 为本部件根节点。仅运行来源可信的代码。
      </details>
    </div>
  );
}
