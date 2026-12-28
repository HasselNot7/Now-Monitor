import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ImagePlus, Plus, Trash2, X } from "lucide-react";
import { api } from "../../api";
import { toast } from "../../lib/toast";
import type { AssetItem, DynIconRule, Metric, PropField, Widget, WidgetsMeta } from "../../types";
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

const OPTION_LABELS: Record<string, string> = {
  plain: "纯色", surface: "主题底板", halo: "柔光", grid: "网格", glass: "玻璃", stripe: "强调色",
  mirror: "上下镜像", rise: "向上", fall: "向下", heat: "热力格（从左到右）",
  dots: "点阵", braille: "盲文点阵", blocks: "方块", bars: "实心条",
  cards: "卡片网格", btop: "紧凑终端行",
  auto: "跟随画布", zh: "中文", en: "English",
  h: "横向", v: "竖向", half: "半圆", full: "整圆",
  contain: "完整显示", cover: "裁切填满", fill: "拉伸",
  left: "左对齐", center: "居中", right: "右对齐",
  overlay: "叠层对比",
  solid: "实线", dashed: "虚线", dotted: "点线",
  none: "无", arrow: "箭头", dot: "圆点", diamond: "菱形",
  uptime: "已播计时", countdown: "倒计时",
  glow: "柔光边框", minimal: "极简文字",
  pill: "圆胶囊", soft: "柔和卡片",
  shrink: "自动缩小",
  window: "最近窗口", session: "本次运行极值",
};

/** 本地图片素材上传与管理控件（用于 image 组件的 url 字段） */
function LocalImagePicker({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const [list, setList] = useState<AssetItem[]>([]);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = () => {
    api.assets().then(d => setList(d.assets || [])).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const upload = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.danger("图片超过 5 MiB 上限");
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("读取图片失败"));
        reader.readAsDataURL(file);
      });
      const rep = await api.uploadAsset(file.name, dataUrl);
      if (rep.saved && rep.entry) {
        onChange(rep.entry.url);
        toast.success(`已上传图片：${rep.entry.name}`, { timeout: 2000 });
        load();
      } else {
        toast.danger("上传失败", { description: rep.error });
      }
    } catch {
      toast.danger("上传失败，请检查服务连接");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const del = async (name: string) => {
    const rep = await api.removeAsset(name).catch(() => ({ removed: false, error: "请求失败" }));
    if (rep.removed) {
      if (value === `/assets/${name}`) onChange("");
      load();
    } else {
      toast.danger("删除失败", { description: rep.error });
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <TF aria-label="图片 URL" className="min-w-0 flex-1" value={value}
          placeholder="粘贴链接或上传本地图片" onChange={onChange} />
        <input ref={inputRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
          onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
        <button type="button" disabled={busy} onClick={() => inputRef.current?.click()}
          className="studio-btn subtle shrink-0" title="上传本地图片（PNG/JPG/WebP/GIF/SVG，上限 5MB）">
          <ImagePlus size={13} />{busy ? "上传中" : "上传"}
        </button>
      </div>
      {!!list.length && (
        <div className="grid grid-cols-4 gap-1.5">
          {list.map(a => {
            const active = value === a.url;
            return (
              <div key={a.name} className={`group relative overflow-hidden rounded-lg border ${
                active ? "border-primary bg-primary/10" : "border-white/10 bg-[#141820]"
              }`}>
                <button type="button" title={a.name} onClick={() => onChange(a.url)}
                  className="block h-11 w-full cursor-pointer p-1">
                  <img src={a.url} alt={a.name} className="h-full w-full object-contain" />
                </button>
                <button type="button" title="删除素材" onClick={() => void del(a.name)}
                  className="absolute right-0.5 top-0.5 hidden size-4 place-items-center rounded bg-black/75 text-default-400 hover:text-danger group-hover:grid">
                  <Trash2 size={10} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function selectOptionLabel(fieldKey: string, opt: string): string {
  if (fieldKey === "effect" && opt === "solid") return "实心高亮";
  if (fieldKey === "variant" && opt === "plain") return "极简分隔";
  if (fieldKey === "track_style" && opt === "solid") return "实心轨道";
  if (fieldKey === "track_style" && opt === "dots") return "点状轨道";
  return OPTION_LABELS[opt] ?? opt;
}

/** 数据属性面板：按后端 props_schema 自动生成控件（8 种类型契约见 docs/new-widget.md）。
 * 与 StyleEditor 对偶：就地改部件字段，清空 = 删键回默认。 */
export function PropsEditor({ w, schema, onChange, metrics, meta, canvas, hideTitle }: {
  canvas: { w: number; h: number };
  w: Widget; schema: PropField[]; onChange: () => void;
  metrics?: Metric[]; meta?: WidgetsMeta | null; hideTitle?: boolean;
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
      {!hideTitle && <SubTitle>属性</SubTitle>}
      {schema.map(f => {
        if (w.type === "matrix" && w.mode === "heat" && f.key === "pitch") return null;
        const v = get(f.key);
        if (f.type === "mapping") {
          return <MappingEditor key={f.key} f={f} w={w} metrics={metrics ?? []} meta={meta} onChange={onChange} />;
        }
        if (f.type === "multiselect") {
          return <MultiselectField key={f.key} f={f} w={w} onChange={onChange} />;
        }
        if ((w.type === "badge" || w.type === "ticker") && f.key === "text") {
          return <MetricInsert key={f.key} label={w.type==="ticker"?"滚动正文":"徽章文字"} value={w.text ?? ""} metrics={metrics ?? []}
            onChange={t => { w.text=t; onChange(); }}/>;
        }
        if (w.type === "image" && f.key === "url") {
          return (
            <div key={f.key} className="flex flex-col gap-1.5">
              <span className="text-xs text-color-desc">{f.label} / 本地素材</span>
              <LocalImagePicker value={typeof v === "string" ? v : ""} onChange={t => set(f.key, t)} />
            </div>
          );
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
                {(f.options ?? []).map(o => <option key={o} value={o}>{selectOptionLabel(f.key, o)}</option>)}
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
