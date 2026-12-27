/** fetch 封装：全部端点与 FastAPI 一一对应；非 2xx 时尽量把后端的 JSON 错误形状透出来。 */

import type {
  AidaPlan,
  AidaStatus,
  CustomComponent,
  HW, Sample,
  LayoutCheck,
  LayoutPreset,
  Metric,
  OverlayConfig,
  Profile,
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
  addCustomMetric: (spec: { sensor_id: string; name: string; unit: string; digits: number; na_zero: boolean }) =>
    sendJSON<{ saved: boolean; error?: string }>("/api/metrics/custom", "POST", spec),
  removeCustomMetric: async (id: string) => {
    const r = await fetch(`/api/metrics/custom?id=${encodeURIComponent(id)}`, { method: "DELETE" });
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
