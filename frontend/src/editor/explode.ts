import { metricName, outPaths } from "../api";
import { clearDraft, loadDraft } from "../draftStore";
import type {
  CardsWidget, ChipsWidget, FreePos, Metric, OverlayConfig, StyledWidget, Widget, WidgetsMeta,
} from "../types";
import type { Rect } from "./geometry";
import { estHeight } from "./widgetRegistry";

/** 草稿转自由画布：mode=free + 给缺坐标的部件排初始位置。 */
export function toFree(d: OverlayConfig) {
  d.canvas.mode = "free";
  const pad = d.canvas.padding || [12, 24];
  let y = pad[0];
  if (d.prompt) {
    y += Math.round((d.prompt.size ?? 19) * 1.2) + 10;
    if (d.prompt.x === undefined) d.prompt.x = pad[1];
    if (d.prompt.y === undefined) d.prompt.y = pad[0];
  }
  for (const w of d.widgets) {
    const p = w as FreePos;
    if (p.x === undefined || p.y === undefined) {
      p.x = pad[1];
      p.y = y;
      y += estHeight(w) + 8;
    }
  }
}

/** 合并旧版 flow/free 两个草稿键到统一键。 */
export function takeStoredDraft(saved: OverlayConfig, draftKey: string): string | null {
  const cur = loadDraft(draftKey);
  const free = loadDraft("free");
  const flow = loadDraft("flow");
  clearDraft("free");
  clearDraft("flow");
  if (cur) return cur;
  const s = JSON.stringify(saved);
  if (free && free !== s) return free;
  if (flow && flow !== s) return flow;
  return free ?? flow ?? null;
}

/** 根据注册表默认值与首指标构造一个新部件（集中管理，不漏任何部件类型）。 */
export function createWidget(
  type: string,
  index: number,
  metrics: Metric[],
  meta: WidgetsMeta | null,
): Widget {
  const paths = outPaths(metrics);
  const first = paths.includes("cpu.usage") ? "cpu.usage" : paths[0];
  const common = [...new Set(["cpu.usage", "gpu.usage", "ram.pct", ...paths].filter(m => paths.includes(m)))].slice(0,3);
  const base: Record<string, unknown> = {
    type,
    x: 48 + (index % 4) * 32,
    y: 40 + (index % 4) * 28,
    ...structuredClone(meta?.widgets[type]?.defaults ?? {}),
  };
  if (
    type === "matrix" || type === "meter" || type === "range" || type === "segments" || type === "trend" || type === "stat" || type === "progress" || type === "gauge" || type === "spark"
    || type === "bars" || type === "light" || type === "dynicon"
  ) {
    Object.assign(base, { type, metric: first });
  }
  if (["liquid","needle","orbit","seven","spectrum","fan"].includes(type)) {
    base.metric = type === "fan" && paths.includes("cpu.fan_rpm") ? "cpu.fan_rpm" : first;
    if (type === "fan" && base.metric !== "cpu.fan_rpm") base.ceiling = 0;
  }
  if (type === "ticker" && first) base.text = "NOW MONITOR    /    {time}    /    {"+first+"}";
  if (type === "rings" || type === "radar") {
    base.metrics = Array.from({length:3}, (_,i)=>({metric:common[i % common.length] || first}));
  }
  if (type === "dynicon") base.mapping = [{op: ">=", value: 80, icon: "alert", high: true}];
  if (type === "trend") base.style = {bg:{color:"#202b40",alpha:95,padding:12,radius:12},accent:"#6da5ff"};
  if (type === "value" || type === "stackbar") {
    Object.assign(base, { type, metrics: { metrics: type === "stackbar" ? common : [first] } });
  }
  if (type === "multispark") {
    const pair = common.slice(0, 2);
    Object.assign(base, {
      type,
      metrics: { metrics: pair.length ? pair : [first] },
    });
  }
  if (type === "html") {
    Object.assign(base, {
      type,
      html: '<div style="font-size:22px;font-weight:700">' + (first ? "{"+first+"}" : "{time}") + '</div>',
    });
  }
  if (type === "cards") {
    const second = common[1] ?? first;
    const stamp = Date.now() % 10000;
    Object.assign(base, {
      type,
      cols: 2, w: 560, gap: 14, item_height: 84,
      items: [
        {
          key: `card${stamp}a`, label: metricName(metrics, first), icon: "cpu",
          bar: first, spark: first,
          value: { metrics: [first] },
          sub: { sep: " · ", metrics: paths.includes("cpu.temp") ? ["cpu.temp"] : [] },
        },
        {
          key: `card${stamp}b`, label: metricName(metrics, second), icon: "gpu",
          bar: second, spark: second,
          value: { metrics: [second] },
          sub: { sep: " · ", metrics: paths.includes("gpu.temp") ? ["gpu.temp"] : [] },
        },
      ],
    });
  }
  if (type === "chips") Object.assign(base, { type, w: 520, items: common });
  if (type === "curve") {
    Object.assign(base, {
      type,
      w: 220, h: 90,
      points: [
        { x: 0.04, y: 0.82, out: [0.14, -0.02], mode: "smooth" },
        { x: 0.36, y: 0.18, in: [-0.14, 0], out: [0.14, 0], mode: "smooth" },
        { x: 0.66, y: 0.82, in: [-0.14, 0], out: [0.14, 0], mode: "smooth" },
        { x: 0.96, y: 0.18, in: [-0.14, 0.02], mode: "smooth" },
      ],
    });
  }
  if (type === "text") Object.assign(base, { type, w: 240, text: first ? "{"+first+"}" : "{time}" });
  if (type === "table") {
    Object.assign(base, {
      type, w: 520,
      items: common.map((m,i) => ({
        key: "row"+i, label: metricName(metrics, m),
        metric: m, bar: m, value: { metrics: [m] },
      })),
    });
  }
  return base as unknown as Widget;
}

/** 指标卡片拆解为原子件（纯数据生成，不含状态/历史副作用）。 */
export function buildExplodedCards(
  w: CardsWidget & StyledWidget, r: Rect,
): { gid: string; groupName: string; atoms: Widget[] } | null {
  const st = (w.style ?? {}) as Record<string, unknown>;
  const cols = Math.max(1, w.cols ?? 4);
  const gap = w.gap ?? 32;
  const ih = w.item_height ?? 66;
  const cw = Math.floor((r.w - (cols - 1) * gap) / cols);
  const titleSize = (st.title_size as number) ?? 17;
  const titleH = 21, gapY = 5, subH = 17;
  const sparkW = Math.max(40, Math.min(300, (st.spark_w as number) ?? 82));
  const sparkH = Math.max(10, Math.min(60, (st.spark_h as number) ?? 17));
  const gid = `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const atoms: Widget[] = [];
  (w.items ?? []).forEach((c, k) => {
    const cx = r.x + (k % cols) * (cw + gap);
    const cy = r.y + Math.floor(k / cols) * (ih + gap);
    const subY = cy + ih - subH;
    if (c.label) atoms.push({
      type: "text", text: c.label, size: titleSize,
      x: cx, y: cy, w: cw, group: gid,
      ...(typeof st.label === "string" ? { style: { color: st.label } } : {}),
    } as unknown as Widget);
    if (c.value?.metrics?.length) atoms.push({
      type: "value", metrics: c.value, size: titleSize,
      x: cx, y: cy, w: cw, align: "right", group: gid,
      ...(typeof st.label === "string" ? { style: { label: st.label } } : {}),
    } as unknown as Widget);
    if (c.bar) atoms.push({
      type: "progress", metric: c.bar, height: Math.min(20, (st.bar_h as number) ?? 13),
      x: cx, y: cy + titleH + gapY, w: cw, group: gid,
      style: {
        ...(typeof st.accent === "string" ? { accent: st.accent } : {}),
        ...(typeof st.track === "string" ? { track: st.track } : {}),
      },
    } as unknown as Widget);
    if (c.spark) atoms.push({
      type: "bars", metric: c.spark, w: sparkW, h: sparkH, samples: 30,
      x: cx, y: subY + Math.max(0, Math.round((subH - sparkH) / 2)), group: gid,
      ...(typeof st.accent === "string" ? { style: { accent: st.accent } } : {}),
    } as unknown as Widget);
    if (c.sub?.metrics?.length) atoms.push({
      type: "value", metrics: c.sub, size: 14, show_name: true,
      x: cx + (c.spark ? sparkW + 8 : 0), y: subY,
      w: cw - (c.spark ? sparkW + 8 : 0), group: gid,
      ...(typeof st.dim === "string" ? { style: { color: st.dim } } : {}),
    } as unknown as Widget);
  });
  if (!atoms.length) return null;
  return { gid, groupName: `卡片拆件 · ${w.items?.length ?? 0} 张`, atoms };
}

/** 小指标行拆解为单个数值组原子件（D5-A）。 */
export function buildExplodedChips(w: ChipsWidget & StyledWidget, r: Rect): Widget | null {
  const items = (w.items ?? []) as (string | { metric: string })[];
  const metrics = items.map(it => (typeof it === "string" ? { metric: it } : it));
  if (!metrics.length) return null;
  const st = (w.style ?? {}) as Record<string, unknown>;
  return {
    type: "value",
    metrics: { metrics },
    size: w.font ?? 15,
    show_name: true,
    x: r.x, y: r.y, w: r.w,
    ...(typeof st.label === "string" || typeof st.color === "string" ? {
      style: {
        ...(typeof st.label === "string" ? { label: st.label } : {}),
        ...(typeof st.color === "string" ? { color: st.color } : {}),
      },
    } : {}),
  } as unknown as Widget;
}
