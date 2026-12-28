import {
  Droplets, Radar, Cpu, AudioLines, Orbit, ChartPie, Binary, ScrollText, Fan, Spline,
  Grid3X3, Frame, Gauge, Clock3, ChartNoAxesCombined, ChartCandlestick, Columns4, Activity, AlignJustify, BarChart3, CircleDashed, Code, Equal, HardDrive, Hash, Image as ImageIcon,
  LayoutGrid, Lightbulb, Minus, Rows3, ShieldAlert, Sigma, Square, Star, Table, Tag, Timer, ToggleRight, TrendingUp, Type,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type {
  AlertbarWidget, CardsWidget, ChipsWidget, CurveWidget, FreePos, HtmlWidget, Metric, MultisparkWidget, ProgressWidget, StackbarWidget,
  TableWidget, TextWidget, ValueWidget, Widget, WidgetGeom, WidgetsMeta,
} from "../types";
import {
  AlertbarEditor, CardsEditor, ChipsEditor, CurveEditor, HtmlEditor, MultisparkEditor, StackbarEditor, TableEditor, TextEditor, ValueEditor,
} from "./inspectors/WidgetInspectors";

/** 前端部件注册表：把此前散落在 EditorPage / editors / PresetThumb 里的
 * 图标、兜底中文名、几何能力、估算高度与自定义检查器收口到这一处。 */

const FALLBACK_LABEL: Record<string, string> = {
  liquid: "液位球",
  needle: "指针仪表",
  radar: "雷达图",
  cores: "核心矩阵",
  spectrum: "峰值频谱",
  orbit: "环形历史",
  rings: "同心环",
  seven: "七段数码管",
  ticker: "滚动信息栏",
  fan: "动态风扇",
  matrix: "点阵波形", frame: "终端边框", meter: "渐变标尺",
  clock: "数字时钟", segments: "分段仪表", trend: "趋势卡片", range: "区间统计",
  multispark: "对比曲线", disks: "磁盘列表", timer: "直播计时器", alertbar: "告警状态条",
  cards: "指标卡片", chips: "小指标行", text: "自定义文字", stat: "大数字",
  progress: "进度条", html: "自定义 HTML", gauge: "圆环仪表",
  spark: "迷你曲线", bars: "柱状条", stackbar: "堆叠条", panel: "背景面板",
  value: "数值组", icon: "图标", image: "图片", divider: "分隔线", curve: "矢量曲线",
  badge: "徽章", light: "状态灯", dynicon: "动态图标", table: "表格",
};

const ICON_MAP: Record<string, LucideIcon> = {
  liquid: Droplets,
  needle: Gauge,
  radar: Radar,
  cores: Cpu,
  spectrum: AudioLines,
  orbit: Orbit,
  rings: ChartPie,
  seven: Binary,
  ticker: ScrollText,
  fan: Fan,
  matrix: Grid3X3, frame: Frame, meter: Gauge,
  clock: Clock3, trend: ChartNoAxesCombined, range: ChartCandlestick, "blocks-meter": Columns4,
  "trending-up": TrendingUp, "hard-drive": HardDrive, timer: Timer, "shield-alert": ShieldAlert,
  "layout-grid": LayoutGrid, "rows-3": Rows3, "type": Type, "hash": Hash,
  "equal": Equal, "code": Code, "circle-dashed": CircleDashed,
  "activity": Activity, "square": Square, "sigma": Sigma,
  "star": Star, "image": ImageIcon, "minus": Minus, "tag": Tag, "spline": Spline,
  "chart-bar": BarChart3, "lightbulb": Lightbulb, "align-justify": AlignJustify,
  "toggle-right": ToggleRight, "table": Table,
};

const FALLBACK_ICON_KEY: Record<string, string> = {
  liquid: "liquid",
  needle: "needle",
  radar: "radar",
  cores: "cores",
  spectrum: "spectrum",
  orbit: "orbit",
  rings: "rings",
  seven: "seven",
  ticker: "ticker",
  fan: "fan",
  matrix: "matrix", frame: "frame", meter: "meter",
  clock: "clock", trend: "trend", range: "range", segments: "blocks-meter",
  multispark: "trending-up", disks: "hard-drive", timer: "timer", alertbar: "shield-alert",
  cards: "layout-grid", chips: "rows-3", text: "type", stat: "hash", progress: "equal",
  html: "code", gauge: "circle-dashed", spark: "activity", bars: "chart-bar",
  stackbar: "align-justify", panel: "square", value: "sigma", icon: "star",
  image: "image", divider: "minus", curve: "spline", badge: "tag", light: "lightbulb",
  dynicon: "toggle-right", table: "table",
};

const DEFAULT_GEOM: WidgetGeom = { resize: "x", stretch: false, show_w: false, show_h: false };

const FALLBACK_GEOM: Record<string, Partial<WidgetGeom>> = {
  liquid: {resize:"box", show_w:true, show_h:true},
  needle: {resize:"box", show_w:true, show_h:true},
  radar: {resize:"box", show_w:true, show_h:true},
  cores: {resize:"box", show_w:true, show_h:true},
  spectrum: {resize:"box", show_w:true, show_h:true},
  orbit: {resize:"box", show_w:true, show_h:true},
  rings: {resize:"box", show_w:true, show_h:true},
  seven: {resize:"box", show_w:true, show_h:true},
  ticker: {resize:"box", show_w:true, show_h:true},
  fan: {resize:"box", show_w:true, show_h:true},
  matrix: {resize:"box", show_w:true, show_h:true},
  frame: {resize:"box", show_w:true, show_h:true},
  meter: {resize:"box", show_w:true, show_h:true},
  segments: {resize:"box", show_w:true, show_h:true},
  trend: {resize:"box", show_w:true, show_h:true},
  multispark: {resize:"box", show_w:true, show_h:true},
  disks: {stretch:true, show_w:true},
  alertbar: {stretch:true, show_w:true},
  clock: {show_w:true}, range: {show_w:true},
  cards: { stretch: true },
  chips: { stretch: true },
  text: { stretch: true },
  table: { stretch: true },
  stat: { show_w: true },
  progress: { resize: "box", show_w: true },
  gauge: { resize: "square" },
  html: { resize: "box", show_w: true, show_h: true },
  spark: { resize: "box", show_w: true, show_h: true },
  bars: { resize: "box", show_w: true, show_h: true },
  panel: { resize: "box", show_w: true, show_h: true },
  icon: { resize: "none" },
  image: { resize: "box", show_w: true, show_h: true },
  divider: { resize: "box", show_w: true, show_h: true },
  curve: { resize: "box", show_w: true, show_h: true },
};

export function widgetLabel(t: string, meta?: WidgetsMeta | null): string {
  return meta?.widgets[t]?.label ?? FALLBACK_LABEL[t] ?? t;
}

export function widgetIcon(t: string, meta?: WidgetsMeta | null): LucideIcon {
  const key = meta?.widgets[t]?.icon ?? FALLBACK_ICON_KEY[t];
  return (key && ICON_MAP[key]) || LayoutGrid;
}

export function geomOf(t: string, meta?: WidgetsMeta | null): WidgetGeom {
  const fromMeta = meta?.widgets[t]?.geom;
  if (fromMeta) return fromMeta;
  return { ...DEFAULT_GEOM, ...FALLBACK_GEOM[t] };
}

export const stretchable = (t: string, meta?: WidgetsMeta | null): boolean => geomOf(t, meta).stretch;

export const heightEditable = (t: string, meta?: WidgetsMeta | null): boolean =>
  geomOf(t, meta).resize === "box";

/** 八向手柄是否对该部件生效：由 geom.resize 统一驱动。 */
export function handleOk(w: Widget, h: string, meta?: WidgetsMeta | null): boolean {
  if (w.type === "divider") return w.vertical ? h === "n" || h === "s" : h === "w" || h === "e";
  const r = geomOf(w.type, meta).resize;
  if (r === "none") return false;
  if (h === "e" || h === "w") return true;
  if (h === "n" || h === "s") return r === "box";
  return r === "box" || r === "square";
}

export function showWFor(w: Widget, meta?: WidgetsMeta | null): boolean {
  if (w.type === "divider") return !w.vertical;
  if (w.type === "gauge" || w.type === "dynicon" || w.type === "icon") return false;
  return (w as FreePos).w !== undefined || geomOf(w.type, meta).show_w;
}

export function showHFor(w: Widget, meta?: WidgetsMeta | null): boolean {
  if (w.type === "divider") return !!w.vertical;
  if (w.type === "progress") return (w as ProgressWidget).orientation === "v";
  return geomOf(w.type, meta).show_h;
}

/** 估算高度（全前端唯一实现，用于 toFree 流式转换；
 * 口径与后端 hwobs/widgets.py 的 *_height() 一致）。 */
export function estHeight(w: Widget): number {
  const line = (px: number) => Math.round(px * 1.2);
  switch (w.type) {
    case "liquid": return w.h ?? 180;
    case "needle": return w.h ?? 178;
    case "radar": return w.h ?? 230;
    case "cores": return w.h ?? 180;
    case "spectrum": return w.h ?? 100;
    case "orbit": return w.h ?? 192;
    case "rings": return w.h ?? 210;
    case "seven": return w.h ?? 78;
    case "ticker": return w.h ?? 46;
    case "fan": return w.h ?? 158;
    case "clock": return line(w.size ?? 32) + (w.date === false ? 0 : 22);
    case "matrix": return w.h ?? 96;
    case "frame": return w.h ?? 160;
    case "meter": return w.h ?? 26;
    case "segments": return w.h ?? 18;
    case "trend": return w.h ?? 118;
    case "range": return line(w.size ?? 18) + 22;
    case "multispark": return w.h ?? 56;
    case "disks": return (w.max_rows ?? 4) * (w.row_h ?? 28);
    case "timer": return line(w.size ?? 20) + 6;
    case "alertbar": return line(w.size ?? 14) + 12;
    case "cards": {
      const cols = Math.max(1, w.cols ?? 4);
      const rows = Math.ceil((w.items?.length ?? 0) / cols);
      return rows * (w.item_height ?? 84) + Math.max(0, rows - 1) * (w.gap ?? 14);
    }
    case "chips": return line(w.font ?? 13) + (w.variant === "plain" ? 0 : 10) + (w.margin_top ?? 0);
    case "text": return line(w.size ?? 19) + (w.margin_top ?? 0);
    case "stat": return line(w.size ?? 26);
    case "progress": return w.orientation === "v" ? (w.h ?? 40) : (w.height ?? 10);
    case "html": return w.h ?? 60;
    case "gauge": return (w.arc === "half" ? (w.size ?? 120) / 2 : (w.size ?? 120)) + (w.label ? 20 : 0);
    case "spark":
    case "bars": return w.h ?? 32;
    case "stackbar": return w.height ?? 12;
    case "panel": return w.h ?? 100;
    case "value": return line(w.size ?? 19);
    case "icon": return w.size ?? 24;
    case "image": return w.h ?? 150;
    case "divider": return w.vertical ? (w.h ?? 40) : (w.thickness ?? 2);
    case "curve": return w.h ?? 90;
    case "badge": return line(w.size ?? 15) + 8;
    case "light": return Math.max(w.size ?? 12, w.label ? line(15) : 0);
    case "dynicon": return w.size ?? 24;
    case "table": return (w.items?.length ?? 0) * (w.row_h ?? 26) + (w.head === false ? 0 : 20);
  }
  return 40;
}

/** 图层面板里显示的人话名字：自定义 w.label 优先，其次按部件内容摘要。 */
export function layerName(w: Widget, labelOf: (t: string) => string): string {
  const own = (w as { label?: string }).label;
  if (typeof own === "string" && own.trim()) return own.trim();
  const base = labelOf(w.type);
  if (w.type === "cards") return `${base} · ${w.items?.length ?? 0} 张`;
  if (w.type === "chips") return `${base} · ${w.items?.length ?? 0} 项`;
  if (w.type === "text") return w.text.slice(0, 14) || base;
  if (w.type === "stat") return w.metric || base;
  if (w.type === "frame") return w.title || base;
  if (w.type === "meter" || w.type === "matrix" || w.type === "trend" || w.type === "range" || w.type === "segments") return base + " · " + w.metric;
  if (w.type === "progress") return `${base} · ${w.metric}`;
  if (w.type === "gauge") return `${base} · ${w.metric}`;
  if (w.type === "spark") return `${base} · ${w.metric}`;
  if (w.type === "bars") return `${base} · ${w.metric}`;
  if (w.type === "stackbar") return `${base} · ${w.metrics?.metrics?.length ?? 0} 段`;
  if (w.type === "multispark") return `${base} · ${w.metrics?.metrics?.length ?? 0} 条`;
  if (w.type === "timer") return `${base} · ${w.prefix || (w.mode === "countdown" ? "倒计时" : "LIVE")}`;
  if (w.type === "light") return `${base} · ${w.metric}`;
  if (w.type === "dynicon") return `${base} · ${w.metric}`;
  if (w.type === "table") return `${base} · ${w.items?.length ?? 0} 行`;
  if (w.type === "value") return `${base} · ${w.metrics?.metrics?.length ?? 0} 项`;
  if (w.type === "icon") return `${base} · ${w.name ?? "cpu"}`;
  if (w.type === "badge") return w.text.slice(0, 14) || base;
  if (w.type === "curve") return `${base} · ${w.points?.length ?? 4} 点`;
  return base;
}

export interface CustomInspectorProps {
  canvas: { w:number; h:number };
  w: Widget;
  metrics: Metric[];
  meta: WidgetsMeta | null;
  onChange: () => void;
}

/** 复杂部件的专属检查器表（纯标量件全部走后端 props_schema → PropsEditor，
 * 不在此重复登记）。 */
export const CUSTOM_INSPECTORS: Partial<Record<Widget["type"], (p: CustomInspectorProps) => ReactNode>> = {
  cards: ({ w, metrics, meta, onChange }) => <CardsEditor w={w as CardsWidget} metrics={metrics} meta={meta} onChange={onChange} compact />,
  chips: ({ w, metrics, onChange }) => <ChipsEditor w={w as ChipsWidget} metrics={metrics} onChange={onChange} />,
  text: ({ w, metrics, onChange }) => <TextEditor w={w as TextWidget} metrics={metrics} onChange={onChange} compact />,
  value: ({ w, metrics, onChange }) => <ValueEditor w={w as ValueWidget} metrics={metrics} onChange={onChange} compact />,
  stackbar: ({ w, metrics, onChange }) => <StackbarEditor w={w as StackbarWidget} metrics={metrics} onChange={onChange} />,
  multispark: ({ w, metrics, onChange }) => <MultisparkEditor w={w as MultisparkWidget} metrics={metrics} onChange={onChange} />,
  alertbar: ({ w, metrics, meta, onChange }) => <AlertbarEditor w={w as AlertbarWidget} metrics={metrics} meta={meta} onChange={onChange} />,
  table: ({ w, metrics, meta, onChange }) => <TableEditor w={w as TableWidget} metrics={metrics} meta={meta} onChange={onChange} />,
  curve: ({ w, onChange }) => <CurveEditor w={w as CurveWidget} onChange={onChange} />,
  html: ({ w, onChange, metrics, canvas }) => <HtmlEditor canvas={canvas} w={w as HtmlWidget} metrics={metrics} onChange={onChange} />,
};
