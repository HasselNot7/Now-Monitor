/** fetch 封装：全部端点与 FastAPI 一一对应；非 2xx 时尽量把后端的 JSON 错误形状透出来。 */

import type {
  AidaPlan,
  AidaStatus,
  AssetItem,
  CustomComponent,
  HW, Sample,
  LayoutCheck,
  LayoutPreset,
  Metric,
  OverlayConfig,
  Profile,
  SourcesConfig,
  UnknownSensor,
  WidgetsMeta,
  Widget,
} from "./types";

export const overlayUrl = import.meta.env.DEV ? "http://127.0.0.1:8765/" : location.origin + "/";
export const frameUrl = (import.meta.env.VITE_BACKEND || "") + "/";

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

async function sendJSON<T>(url: string, method: string, body: unknown, revision?: string): Promise<T> {
  const r = await fetch(url, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  return { status: r.status, ...(data as object) } as T;
}

export const api = {
  monitor: () => getJSON<{hw: HW; history: Sample[]}>("/api/monitor"),
  overlay: async () => {
    const r = await fetch("/overlay.json", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error("无法读取已发布版式");
    return { layout: await r.json() as OverlayConfig, revision: r.headers.get("ETag") ?? "" };
  },
  metrics: () => getJSON<{ metrics: Metric[]; error?: string }>("/metrics.json"),
  widgetsMeta: () => getJSON<WidgetsMeta>("/api/widgets/meta"),
  fonts: () => getJSON<{ recommended: string[]; recommended_zh?: string[]; system: string[] }>("/api/fonts"),
  layoutCheck: () => getJSON<LayoutCheck>("/api/layout-check"),
  layoutCheckDraft: (cfg: unknown) =>
    sendJSON<LayoutCheck & { errors?: string[] }>("/api/layout-check", "POST", cfg),
  aidaStatus: () => getJSON<AidaStatus>("/api/aida/status"),
  aidaPlan: () => getJSON<AidaPlan>("/api/aida/plan"),
  saveConfig: (cfg: OverlayConfig, revision: string) =>
    sendJSON<{ saved: boolean; status: number; revision: string; errors?: string[]; warnings?: string[] }>(
      "/api/config", "PUT", cfg, revision),
  rollback: (revision: string) =>
    sendJSON<{ restored: boolean; errors?: string[] }>("/api/config/rollback", "POST", {}, revision),
  unknownSensors: () =>
    getJSON<{ ok: boolean; error?: string; unknown: UnknownSensor[] }>("/api/sensors/unknown"),
  seedPresetMetrics: () =>
    sendJSON<{ added: number; ids: string[]; error?: string }>("/api/metrics/preset", "POST", {}),
  layoutPresets: () => getJSON<{ presets: LayoutPreset[] }>("/api/layout/presets"),
  saveLayoutPreset: (spec: { name: string; desc: string; config: OverlayConfig }) =>
    sendJSON<{ saved: boolean; entry?: LayoutPreset; errors?: string[] }>(
      "/api/layout/presets", "POST", spec),
  removeLayoutPreset: async (id: string) => {
    const r = await fetch(`/api/layout/presets?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; error?: string }>;
  },
  components: () => getJSON<{ components: CustomComponent[] }>("/api/layout/components"),
  addComponent: (spec: { name: string; widgets: Widget[] }) =>
    sendJSON<{ saved: boolean; entry?: CustomComponent; errors?: string[] }>(
      "/api/layout/components", "POST", spec),
  removeComponent: async (id: string) => {
    const r = await fetch(`/api/layout/components?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; error?: string }>;
  },
  profiles: () => getJSON<{ profiles: Profile[]; active: string | null }>("/api/profiles"),
  saveProfile: (name: string) =>
    sendJSON<{ saved: boolean; entry?: Profile; error?: string }>("/api/profiles", "POST", { name }),
  activateProfile: (name: string) =>
    sendJSON<{ activated: boolean; entry?: Profile; error?: string }>("/api/profiles/activate", "POST", { name }),
  removeProfile: async (name: string) => {
    const r = await fetch(`/api/profiles?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; error?: string }>;
  },
  addCustomMetric: (spec: {
    sensor_id?: string;
    expr?: string;
    out_key?: string;
    name: string;
    unit: string;
    digits: number;
    na_zero?: boolean;
    warn_op?: ">=" | "<=";
    warn_value?: number;
    provider?: "aida64" | "hwinfo" | "formula";
  }) => sendJSON<{ saved: boolean; error?: string }>("/api/metrics/custom", "POST", spec),
  updateCustomMetric: (spec: {
    id: string;
    name: string;
    out_key?: string;
    unit: string;
    digits: number;
    expr?: string;
    na_zero?: boolean;
    warn_op?: "" | ">=" | "<=";
    warn_value?: number;
  }) => sendJSON<{ saved: boolean; error?: string }>("/api/metrics/custom", "PUT", spec),
  previewFormula: (expr: string) =>
    sendJSON<{ ok: boolean; value?: number | null; error?: string }>("/api/metrics/formula/preview", "POST", { expr }),
  sources: () => getJSON<SourcesConfig>("/api/sources"),
  saveSources: (spec: { order: string[]; disabled: string[] }) =>
    sendJSON<{ saved: boolean; order?: string[]; disabled?: string[]; error?: string }>("/api/sources", "PUT", spec),
  removeCustomMetric: async (id: string) => {
    const r = await fetch(`/api/metrics/custom?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; error?: string }>;
  },
  saveCustomTheme: (label: string, vars: Record<string, string>) =>
    sendJSON<{ saved: boolean; id?: string; themes?: WidgetsMeta["themes"]; error?: string }>(
      "/api/themes/custom", "POST", { label, vars }),
  removeCustomTheme: async (id: string) => {
    const r = await fetch(`/api/themes/custom?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; themes?: WidgetsMeta["themes"]; error?: string }>;
  },
  assets: () => getJSON<{ assets: AssetItem[] }>("/api/assets"),
  uploadAsset: (name: string, data: string) =>
    sendJSON<{ saved: boolean; entry?: AssetItem; error?: string }>("/api/assets", "POST", { name, data }),
  removeAsset: async (name: string) => {
    const r = await fetch(`/api/assets?name=${encodeURIComponent(name)}`, { method: "DELETE" });
    return r.json() as Promise<{ removed: boolean; error?: string }>;
  },
  shutdownApp: () =>
    sendJSON<{ quitting: boolean; reason?: string }>("/api/app/shutdown", "POST", { confirm: true }),
};

export const outPaths = (metrics: Metric[]): string[] =>
  metrics.filter(m => m.out).map(m => m.out!);

export const metricName = (metrics: Metric[], path: string): string =>
  metrics.find(m => m.out === path)?.name || path;

export const fmt = (v: unknown, m: Metric): string => {
  if (v == null) return "—";
  const num = typeof v === "number" ? v : parseFloat(String(v));
  if (Number.isNaN(num)) return String(v);
  const s = (num / (m.divide ?? 1)).toFixed(m.digits ?? 0);
  if (m.unit == null) return s;
  return m.unit === "%" ? `${s}%` : `${s} ${m.unit}`;
};

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
