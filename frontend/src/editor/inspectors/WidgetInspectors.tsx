import { Accordion, AccordionItem } from "@heroui/accordion";
import { Checkbox } from "@heroui/checkbox";
import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { MetricInsert } from "../controls/MetricInsert";
import type {
  CardItem, CardsWidget, ChipsWidget, HtmlWidget, Metric, StackbarWidget,
  TableRow, TableWidget, TextWidget, ValueWidget, WidgetsMeta,
} from "../../types";
import { Btn, CARD_CLS, FieldLabel, Hint, SubTitle, TSwitch } from "../../ui";
import { MetricSelect, MiniBtn, outPaths, TF } from "../controls/FieldPrimitives";
import { GroupDefEditor, GroupSepEditor } from "../controls/GroupDefEditor";
import { MappingList } from "../controls/MappingList";

const GROUP_TITLES: Record<string, string> = {
  cpu: "CPU", gpu: "显卡", ram: "内存", net: "网络", misc: "主板 / 其他", custom: "自定义",
};

function CardEditor({ w, card, index, metrics, onChange, compact }: {
  w: CardsWidget;
  card: CardItem;
  index: number;
  metrics: Metric[];
  onChange: () => void;
  compact?: boolean;
}) {
  return (
    <div className={`${CARD_CLS} rounded-2xl p-4`}>
      <div className="mb-4 flex items-center justify-between">
        <b className="text-[15px] font-bold text-foreground">卡 {index + 1}</b>
        <Btn variant="ghost" className="h-7 min-w-0 px-2 text-xs text-default-500 hover:text-danger"
          isDisabled={w.items.length === 1}
          onPress={() => { w.items.splice(index, 1); w.cols = Math.min(w.cols ?? 4, w.items.length); onChange(); }}>
          删卡
        </Btn>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <FieldLabel>标题（卡片左上）</FieldLabel>
          <TF
            aria-label="卡片标题"
            defaultValue={card.label ?? ""} className={compact ? "w-full font-poppins" : "max-w-md font-poppins"}
            onChange={v => { card.label = v; onChange(); }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldLabel>进度条</FieldLabel>
            <MetricSelect metrics={metrics} value={card.bar} compact onChange={
              v => { if (v) card.bar = v; else delete card.bar; onChange(); }} />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <FieldLabel>迷你曲线</FieldLabel>
            <MetricSelect metrics={metrics} value={card.spark} compact onChange={
              v => { if (v) card.spark = v; else delete card.spark; onChange(); }} />
          </div>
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

export function CardsEditor({ w, metrics, onChange, compact }: {
  w: CardsWidget; metrics: Metric[]; onChange: () => void; compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {w.items.map((c, i) => (
        <CardEditor key={c.key ?? i} w={w} card={c} index={i} metrics={metrics} onChange={onChange} compact={compact} />
      ))}
      <MiniBtn onClick={() => {
        const first = outPaths(metrics)[0];
        const keys = new Set(w.items.map(c => c.key));
        let n = 1;
        while (keys.has(`card${n}`)) n += 1;
        w.items.push({
          key: `card${n}`, label: "新卡片", bar: first,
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
  const inChips = new Set(w.items || []);
  const byPrefix = new Map<string, string[]>();
  for (const p of outPaths(metrics)) {
    const prefix = p.split(".")[0];
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix)!.push(p);
  }
  return (
    <div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel>字号</FieldLabel>
        <TF
          aria-label="字号" type="number"
          defaultValue={String(w.font ?? 15)} className="w-full font-poppins"
          onChange={v => { w.font = +v || 15; onChange(); }}
        />
      </div>
      <Accordion
        selectionMode="multiple"
        variant="splitted"
        className="mt-3 px-0 shadow-none"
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
  return (
    <div className="flex flex-col gap-4">
      <GroupDefEditor value={w.metrics} onInit={g => { w.metrics = g; }}
        title="堆叠段（按值占比分宽）" allowLabel={false} metrics={metrics} onChange={onChange} compact />
      <div className="flex min-w-0 flex-col gap-1.5">
        <FieldLabel>条粗 px</FieldLabel>
        <TF type="number" className="w-full" defaultValue={String(w.height ?? 12)}
          onChange={v => { w.height = +v || 12; onChange(); }} />
      </div>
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
