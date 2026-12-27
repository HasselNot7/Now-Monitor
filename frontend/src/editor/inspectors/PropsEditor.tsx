import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import type { DynIconRule, Metric, PropField, Widget, WidgetsMeta } from "../../types";
import { Btn, FieldLabel, Hint, SubTitle, TSwitch } from "../../ui";
import { IntField, MetricSelect, TF } from "../controls/FieldPrimitives";
import { MetricInsert } from "../controls/MetricInsert";
import { iconLabel, MappingList } from "../controls/MappingList";

function IconField({ f, value, icons, onSet }: {
  f: PropField; value: unknown; icons: string[]; onSet: (v: string) => void;
}) {
  const opts = f.options?.length ? f.options : icons;
  return (
    <select value={typeof value === "string" ? value : String(f.default ?? "")}
      onChange={e => onSet(e.target.value)} aria-label={f.label}
      className="h-8 min-w-0 max-w-[168px] cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
      {f.allow_empty && <option value="">— 留空 —</option>}
      {opts.map(n => <option key={n} value={n}>{iconLabel(n)}</option>)}
    </select>
  );
}

function MetricField({ f, w, metrics, onChange }: {
  f: PropField; w: Widget; metrics: Metric[]; onChange: () => void;
}) {
  const node = w as unknown as Record<string, unknown>;
  const v = typeof node[f.key] === "string" ? node[f.key] as string : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel>{f.label}</FieldLabel>
      <MetricSelect metrics={metrics} value={v} allowEmpty={false} compact
        onChange={nv => { if (nv) { node[f.key] = nv; onChange(); } }} />
    </div>
  );
}

function MappingEditor({ f, w, metrics, meta, onChange }: {
  f: PropField; w: Widget; metrics: Metric[]; meta?: WidgetsMeta | null; onChange: () => void;
}) {
  const node = w as unknown as Record<string, unknown>;
  const rows = (Array.isArray(node[f.key]) ? node[f.key] : []) as DynIconRule[];
  const commit = (next: DynIconRule[]) => {
    if (next.length) node[f.key] = next;
    else delete node[f.key];
    onChange();
  };
  const metric = metrics.find(x => x.out === (typeof node.metric === "string" ? node.metric : ""));
  return (
    <MappingList label={f.label} rows={rows}
      ops={f.ops ?? meta?.mapping_ops ?? []}
      icons={f.icons ?? meta?.icons ?? []}
      metric={metric} commit={commit} />
  );
}

function MultiselectField({ f, w, onChange }: {
  f: PropField; w: Widget; onChange: () => void;
}) {
  const node = w as unknown as Record<string, unknown>;
  const choices = f.choices ?? [];
  const cur = (Array.isArray(node[f.key]) ? node[f.key] : (f.default ?? [])) as string[];
  const commit = (next: string[]) => {
    if (next.length) node[f.key] = next;
    else delete node[f.key];
    onChange();
  };
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= cur.length) return;
    const next = cur.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const labelOf = (id: string) => choices.find(c => c.id === id)?.label ?? id;
  const tiny = "h-6 min-w-0 w-6 px-0";
  const rest = choices.filter(c => !cur.includes(c.id));
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FieldLabel>{f.label}</FieldLabel>
      <div className="flex flex-wrap gap-1.5">
        {cur.map((id, i) => (
          <span key={id}
            className="flex items-center gap-0.5 rounded-lg border border-primary/40 bg-primary/15 py-0.5 pr-0.5 pl-2 text-xs text-foreground">
            {i + 1}. {labelOf(id)}
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="前移"
              onPress={() => move(i, -1)}><ChevronUp size={12} /></Btn>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="后移"
              onPress={() => move(i, 1)}><ChevronDown size={12} /></Btn>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="移除这一列"
              onPress={() => commit(cur.filter((_, j) => j !== i))}><X size={12} /></Btn>
          </span>
        ))}
        {!cur.length && <Hint className="text-xs">一列都没选 —— 表格没有可画的列。</Hint>}
      </div>
      {!!rest.length && (
        <div className="flex flex-wrap gap-1.5">
          {rest.map(c => (
            <Btn key={c.id} size="sm" variant="ghost"
              className="h-6 rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-xs"
              title={`加到列尾：${c.label}`} onPress={() => commit([...cur, c.id])}>
              <Plus size={11} className="mr-1" />{c.label}
            </Btn>
          ))}
        </div>
      )}
    </div>
  );
}

/** 数据属性面板：按后端 props_schema 自动生成控件（8 种类型契约见 docs/new-widget.md）。
 * 与 StyleEditor 对偶：就地改部件字段，清空 = 删键回默认。 */
export function PropsEditor({ w, schema, onChange, metrics, meta, canvas }: {
  canvas: { w: number; h: number };
  w: Widget; schema: PropField[]; onChange: () => void;
  metrics?: Metric[]; meta?: WidgetsMeta | null;
}) {
  const get = (key: string): unknown => (w as unknown as Record<string, unknown>)[key];
  const set = (key: string, v: unknown) => {
    const node = w as unknown as Record<string, unknown>;
    if (w.type === "progress" && key === "orientation" && v !== (w.orientation ?? "h")) {
      if (v === "v") {
        w.h = w.w ?? 260;
        w.w = w.height ?? 10;
      } else {
        w.height = w.w ?? 10;
        w.w = w.h ?? 260;
        delete w.h;
      }
    }
    if (w.type === "divider" && key === "vertical" && v !== !!w.vertical) {
      if (v) { w.h = w.w ?? 200; delete w.w; }
      else { w.w = w.h ?? 40; delete w.h; }
    }
    if ((w.type === "divider" && key === "vertical") || (w.type === "progress" && key === "orientation")) {
      // 改变朝向时让整条线留在可视范围内。
      const vertical = w.type === "divider" ? !!v : v === "v";
      if (vertical) {
        w.h = Math.min(canvas.h, w.h ?? 40);
        w.y = Math.min(w.y ?? 0, canvas.h - w.h);
      } else {
        w.w = Math.min(canvas.w, w.w ?? 200);
        w.x = Math.min(w.x ?? 0, canvas.w - w.w);
      }
    }
    if ((w.type === "dynicon" || w.type === "gauge") && key === "size") delete w.w;
    if (v === undefined || v === "") delete node[key];
    else node[key] = v;
    onChange();
  };
  return (
    <div className="flex flex-col gap-2">
      <SubTitle>属性</SubTitle>
      {schema.map(f => {
        const v = get(f.key);
        if (f.type === "mapping") {
          return <MappingEditor key={f.key} f={f} w={w} metrics={metrics ?? []} meta={meta} onChange={onChange} />;
        }
        if (f.type === "multiselect") {
          return <MultiselectField key={f.key} f={f} w={w} onChange={onChange} />;
        }
        if (w.type === "badge" && f.key === "text") {
          return <MetricInsert key={f.key} label="徽章文字" value={w.text ?? ""} metrics={metrics ?? []}
            onChange={t => { w.text=t; onChange(); }}/>;
        }
        if (f.type === "metric") {
          return <MetricField key={f.key} f={f} w={w} metrics={metrics ?? []} onChange={onChange} />;
        }
        return (
          <div key={f.key} className="flex items-center justify-between gap-3">
            <span className="min-w-0 flex-1 truncate text-xs text-color-desc">{f.label}</span>
            {f.type === "text" && (
              <TF aria-label={f.label} className="w-[53%]" value={typeof v === "string" ? v : ""}
                placeholder={typeof f.default === "string" ? f.default : ""}
                onChange={t => set(f.key, t)} />
            )}
            {f.type === "int" && (
              <IntField v={v} f={f} onSet={n => set(f.key, n)} />
            )}
            {f.type === "bool" && (
              <TSwitch size="sm" isSelected={v === undefined ? !!f.default : !!v}
                onChange={b => set(f.key, b)} />
            )}
            {f.type === "select" && (
              <select aria-label={f.label} value={typeof v === "string" ? v : String(f.default ?? "")}
                onChange={e => set(f.key, e.target.value)}
                className="h-8 cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
                {(f.options ?? []).map(o => <option key={o} value={o}>{({auto:"跟随画布",zh:"中文",en:"English",h:"横向",v:"竖向",half:"半圆",full:"整圆",contain:"完整显示",cover:"裁切填满",fill:"拉伸"} as Record<string,string>)[o] ?? o}</option>)}
              </select>
            )}
            {f.type === "icon" && (
              <IconField f={f} value={v} icons={meta?.icons ?? []} onSet={t => set(f.key, t)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
