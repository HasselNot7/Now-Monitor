import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown, Palette, RotateCcw, SlidersHorizontal, Sparkles, Square, Trash2, X } from "lucide-react";
import type { StyleField, Widget } from "../../types";
import { TSwitch } from "../../ui";

type Stop = [number, string];

function colorTileLabel(f: StyleField): string {
  const clean = f.label.split("（")[0].trim();
  if (clean && clean !== "强调色" && clean !== "文字颜色" && clean !== "名字 / 标签颜色" && clean !== "次要 / 线条颜色") {
    return clean;
  }
  return SHORT_COLOR_LABEL[f.key] || clean;
}

const SHORT_COLOR_LABEL: Record<string, string> = {
  color: "文字",
  label: "标签",
  accent: "强调色",
  high: "告警色",
  dim: "次要",
  track: "底轨",
  secondary: "第二强调",
  middle: "中间色",
};

const BG_SWATCHES = [
  { hex: "#282c34", name: "OneDark 卡片" },
  { hex: "#21252b", name: "OneDark 深底" },
  { hex: "#171a21", name: "沉静暗槽" },
  { hex: "#f8fafc", name: "浅色卡片" },
];

const GRADIENT_PRESETS: { name: string; stops: Stop[] }[] = [
  { name: "One Dark 负载", stops: [[0, "#98c379"], [58, "#e5c07b"], [100, "#e06c75"]] },
  { name: "冰蓝热力", stops: [[0, "#61afef"], [35, "#98c379"], [70, "#e5c07b"], [100, "#e06c75"]] },
  { name: "鼠尾草单色", stops: [[0, "#5c7c52"], [50, "#98c379"], [100, "#c2e3a8"]] },
  { name: "琥珀暖调", stops: [[0, "#e5c07b"], [55, "#d19a66"], [100, "#e06c75"]] },
  { name: "石墨灰阶", stops: [[0, "#5c6370"], [55, "#9aa3b2"], [100, "#dcdfe4"]] },
];

const DEFAULT_RAMP: Stop[] = [[0, "#98c379"], [60, "#e5c07b"], [100, "#e06c75"]];

function parseHex(c: string): [number, number, number] {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return [152, 195, 121];
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join("") : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${f(r)}${f(g)}${f(b)}`;
}

function sampleHex(ramp: Stop[], pct: number): string {
  const sorted = [...ramp].sort((a, b) => a[0] - b[0]);
  if (pct <= sorted[0][0]) return sorted[0][1];
  const last = sorted[sorted.length - 1];
  if (pct >= last[0]) return last[1];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [p0, c0] = sorted[i], [p1, c1] = sorted[i + 1];
    if (pct >= p0 && pct <= p1) {
      const k = p1 > p0 ? (pct - p0) / (p1 - p0) : 0;
      const a = parseHex(c0), b = parseHex(c1);
      return toHex(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    }
  }
  return last[1];
}

function rampCss(ramp: Stop[]): string {
  const sorted = [...ramp].sort((a, b) => a[0] - b[0]);
  return `linear-gradient(to right, ${sorted.map(([p, c]) => `${c} ${p}%`).join(", ")})`;
}

/** 紧凑取色方格（Lightroom / Figma 风格：双列排布、一键取色、悬停清除） */
function ColorTile({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="st-color-tile" data-set={!!value}>
      <button
        type="button"
        className="st-color-chip"
        title={value ? `${label}：${value}（点击修改）` : `${label}：跟随主题（点击自定义）`}
        style={value ? { background: value } : undefined}
        onClick={() => inputRef.current?.click()}
      />
      <input
        ref={inputRef}
        type="color"
        aria-label={label}
        className="sr-only"
        value={value || "#98c379"}
        onChange={e => onChange(e.target.value)}
      />
      <button type="button" className="st-color-meta" onClick={() => inputRef.current?.click()}>
        <span className="st-color-name">{label}</span>
        <span className="st-color-hex">{value ? value.toUpperCase() : "默认"}</span>
      </button>
      {value && (
        <button type="button" className="st-color-clear" title="恢复默认" onClick={() => onChange("")}>
          <X size={11} />
        </button>
      )}
    </div>
  );
}

/** Lightroom 风格参数滑杆（滑杆 + 可直接编辑的数字盒 + 自动恢复） */
function StudioSlider({
  label, value, fallback, min, max, step = 1, unit = "", onChange,
}: {
  label: string;
  value?: number;
  fallback: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number | undefined) => void;
}) {
  const shown = value ?? fallback;
  const [draft, setDraft] = useState(value == null ? "" : String(value));
  useEffect(() => { setDraft(value == null ? "" : String(value)); }, [value]);

  return (
    <div className="st-slider-row">
      <div className="st-slider-head">
        <span className="st-slider-label">{label}</span>
        <div className="st-slider-val">
          <input
            type="number"
            aria-label={label}
            min={min}
            max={max}
            step={step}
            placeholder={String(fallback)}
            value={draft}
            onChange={e => {
              const raw = e.target.value;
              setDraft(raw);
              if (!raw.trim()) { onChange(undefined); return; }
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n) && n >= min && n <= max) onChange(step === 1 ? Math.round(n) : n);
            }}
            onBlur={() => setDraft(value == null ? "" : String(value))}
          />
          {unit && <span className="st-slider-unit">{unit}</span>}
          {value != null && (
            <button type="button" className="st-mini-reset" title="恢复默认" onClick={() => onChange(undefined)}>
              <RotateCcw size={10} />
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        aria-label={`${label} 滑杆`}
        className="st-range"
        min={min}
        max={max}
        step={step}
        value={Math.max(min, Math.min(max, shown))}
        onChange={e => onChange(step === 1 ? Math.round(+e.target.value) : +e.target.value)}
      />
    </div>
  );
}

/** Photoshop / Lightroom 风格可打点渐变色带编辑器 */
function GradientRampEditor({
  enabled, stops, onToggle, onChange,
}: {
  enabled: boolean;
  stops?: Stop[];
  onToggle: (v: boolean) => void;
  onChange: (next: Stop[] | undefined) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const list: Stop[] = Array.isArray(stops) && stops.length >= 2 ? stops : DEFAULT_RAMP;
  const [active, setActive] = useState(0);
  const [draggingDel, setDraggingDel] = useState(false);
  const safeActive = Math.min(active, list.length - 1);
  const curStop = list[safeActive];

  const commit = (next: Stop[], selectIdx?: number) => {
    const tagged = next.map((s, i) => ({ s, orig: i }));
    tagged.sort((a, b) => a.s[0] - b.s[0]);
    const sorted = tagged.map(t => t.s);
    if (selectIdx != null) {
      const mapped = tagged.findIndex(t => t.orig === selectIdx);
      if (mapped >= 0) setActive(mapped);
    }
    if (!enabled) onToggle(true);
    onChange(sorted);
  };

  const addStopAt = (e: React.MouseEvent<HTMLDivElement>) => {
    if (list.length >= 8) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const col = sampleHex(list, pct);
    const next: Stop[] = [...list.map(([p, c]): Stop => [p, c]), [pct, col]];
    commit(next, next.length - 1);
  };

  const startDragPin = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    e.preventDefault();
    setActive(idx);
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const base: Stop[] = list.map(([p, c]) => [p, c]);
    let willDelete = false;

    const move = (ev: MouseEvent) => {
      const pct = Math.max(0, Math.min(100, Math.round(((ev.clientX - rect.left) / rect.width) * 100)));
      willDelete = base.length > 2 && (ev.clientY - rect.bottom > 34);
      setDraggingDel(willDelete);
      if (!willDelete) {
        const next: Stop[] = base.map(([p, c], i) => (i === idx ? [pct, c] : [p, c]));
        const tagged = next.map((s, i) => ({ s, orig: i })).sort((a, b) => a.s[0] - b.s[0]);
        setActive(tagged.findIndex(t => t.orig === idx));
        onChange(tagged.map(t => t.s));
      }
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setDraggingDel(false);
      if (willDelete && base.length > 2) {
        const rest = base.filter((_, i) => i !== idx);
        setActive(Math.min(idx, rest.length - 1));
        onChange(rest);
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  return (
    <div className="st-grad-box">
      <div className="st-grad-top">
        <span>启用渐变色带</span>
        <div className="st-grad-top-r">
          {stops && (
            <button type="button" className="st-mini-reset-txt" onClick={() => { setActive(0); onChange(undefined); }}>
              重置色带
            </button>
          )}
          <TSwitch size="sm" isSelected={enabled} onChange={onToggle} />
        </div>
      </div>

      <div className={enabled ? "st-grad-body" : "st-grad-body disabled"}>
        {/* 色带主体：点击任意位置打点加色标 */}
        <div
          ref={barRef}
          className="st-grad-bar"
          title={list.length < 8 ? "点击色带任意位置添加色标节点" : "最多支持 8 个色标节点"}
          style={{ background: rampCss(list) }}
          onClick={addStopAt}
        />

        {/* 可拖动色标针脚 */}
        <div className="st-grad-pins">
          {list.map(([pct, col], i) => (
            <button
              key={i}
              type="button"
              className="st-grad-pin"
              data-active={i === safeActive}
              data-deleting={i === safeActive && draggingDel}
              title={`节点 ${i + 1}（${pct}%）· 左右拖动调位置${list.length > 2 ? " · 向下拖出删除" : ""}`}
              style={{ left: `${pct}%` }}
              onMouseDown={e => startDragPin(e, i)}
              onDoubleClick={() => { setActive(i); colorInputRef.current?.click(); }}
            >
              <i style={{ background: col }} />
            </button>
          ))}
        </div>

        {/* 选中节点编辑条 */}
        {curStop && (
          <div className="st-grad-active">
            <button
              type="button"
              className="st-grad-swatch"
              title="点击修改此节点颜色"
              style={{ background: curStop[1] }}
              onClick={() => colorInputRef.current?.click()}
            />
            <input
              ref={colorInputRef}
              type="color"
              aria-label="当前节点颜色"
              className="sr-only"
              value={curStop[1]}
              onChange={e => {
                const next: Stop[] = list.map(([p, c], i) => (i === safeActive ? [p, e.target.value] : [p, c]));
                commit(next, safeActive);
              }}
            />
            <span className="st-grad-hex">{curStop[1].toUpperCase()}</span>
            <label className="st-grad-pos">
              <span>位置</span>
              <input
                type="number"
                aria-label="节点位置 %"
                min={0}
                max={100}
                value={curStop[0]}
                onChange={e => {
                  const n = e.target.valueAsNumber;
                  if (!Number.isFinite(n)) return;
                  const pct = Math.max(0, Math.min(100, Math.round(n)));
                  const next: Stop[] = list.map(([p, c], i) => (i === safeActive ? [pct, c] : [p, c]));
                  commit(next, safeActive);
                }}
              />
              <span>%</span>
            </label>
            <button
              type="button"
              className="st-grad-del"
              title="删除此色标（至少保留 2 个）"
              disabled={list.length <= 2}
              onClick={() => {
                const next = list.filter((_, i) => i !== safeActive);
                setActive(Math.min(safeActive, next.length - 1));
                onChange(next);
              }}
            >
              <Trash2 size={12} />
            </button>
          </div>
        )}

        {/* 快捷渐变预设 */}
        <div className="st-grad-presets">
          {GRADIENT_PRESETS.map(pr => (
            <button
              key={pr.name}
              type="button"
              className="st-grad-preset"
              title={`应用预设：${pr.name}`}
              style={{ background: rampCss(pr.stops) }}
              onClick={() => {
                setActive(0);
                if (!enabled) onToggle(true);
                onChange(pr.stops.map(([p, c]) => [p, c]));
              }}
            />
          ))}
        </div>
        <div className="st-grad-hint">点击色带加点 · 左右拖动定位 · 向下拖出删点（{list.length}/8）</div>
      </div>
    </div>
  );
}

/** Lightroom 风格可折叠属性分区（所有检查器面板共用） */
export function StudioSection({
  icon, title, summary, badgeCount = 0, defaultOpen = true, onReset, actions, children,
}: {
  icon: ReactNode;
  title: string;
  summary?: ReactNode;
  badgeCount?: number;
  defaultOpen?: boolean;
  onReset?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="st-section" data-open={open}>
      <div className="st-sec-head" onClick={() => setOpen(v => !v)}>
        <ChevronDown size={13} className={open ? "st-sec-chev open" : "st-sec-chev"} />
        <span className="st-sec-ic">{icon}</span>
        <span className="st-sec-title">{title}</span>
        {summary && <span className="st-sec-summary">{summary}</span>}
        {badgeCount > 0 && <span className="st-sec-badge">{badgeCount}</span>}
        {badgeCount > 0 && onReset && (
          <button
            type="button"
            className="st-sec-reset"
            title={`重置「${title}」`}
            onClick={e => { e.stopPropagation(); onReset(); }}
          >
            重置
          </button>
        )}
        {actions && (
          <span className="st-sec-actions" onClick={e => e.stopPropagation()}>
            {actions}
          </span>
        )}
      </div>
      {open && <div className="st-sec-body">{children}</div>}
    </div>
  );
}

/** 外观工作室（Lightroom / PS 分区布局）：按后端 style_schema 自动归组为
 * 配色 / 渐变色带 / 底板与边框 / 形态与细节 四个可折叠模块。 */
export function StyleEditor({ w, schema, onChange }: {
  w: Widget;
  schema: StyleField[];
  onChange: () => void;
}) {
  const get = (key: string): unknown => {
    let node: unknown = w.style;
    for (const p of key.split(".")) {
      if (node && typeof node === "object" && p in (node as Record<string, unknown>)) {
        node = (node as Record<string, unknown>)[p];
      } else return undefined;
    }
    return node;
  };

  const set = (key: string, v: unknown) => {
    if (!w.style || typeof w.style !== "object") w.style = {};
    let node = w.style as Record<string, unknown>;
    const parts = key.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!node[p] || typeof node[p] !== "object") node[p] = {};
      node = node[p] as Record<string, unknown>;
    }
    const last = parts[parts.length - 1];
    if (v === undefined || v === "") delete node[last];
    else node[last] = v;
    // 清理空 bg 对象
    if (parts.length > 1 && w.style && typeof w.style === "object") {
      const top = (w.style as Record<string, unknown>)[parts[0]];
      if (top && typeof top === "object" && !Object.keys(top as object).length) {
        delete (w.style as Record<string, unknown>)[parts[0]];
      }
    }
    onChange();
  };

  const clearKeys = (keys: string[]) => {
    if (!w.style || typeof w.style !== "object") return;
    for (const key of keys) {
      const parts = key.split(".");
      if (parts.length === 1) delete (w.style as Record<string, unknown>)[key];
      else {
        const sub = (w.style as Record<string, unknown>)[parts[0]];
        if (sub && typeof sub === "object") {
          delete (sub as Record<string, unknown>)[parts[1]];
          if (!Object.keys(sub as object).length) delete (w.style as Record<string, unknown>)[parts[0]];
        }
      }
    }
    onChange();
  };

  // 将 schema 字段按功能域自动分组
  const hasStopsField = schema.some(f => f.key === "stops");
  const gradField = schema.find(f => f.key === "gradient");
  const middleField = schema.find(f => f.key === "middle");

  const colorFields = schema.filter(f =>
    f.type === "color" && !f.key.startsWith("bg.") && !(hasStopsField && f.key === "middle"),
  );
  const opacityField = schema.find(f => f.key === "opacity");
  const bgFields = schema.filter(f => f.key.startsWith("bg."));

  const usedKeys = new Set([
    ...colorFields.map(f => f.key),
    ...(opacityField ? [opacityField.key] : []),
    ...bgFields.map(f => f.key),
    ...(hasStopsField ? ["stops", "gradient", "middle"] : (gradField ? ["gradient"] : [])),
  ]);
  const detailFields = schema.filter(f => !usedKeys.has(f.key));

  const colorModCount = colorFields.filter(f => get(f.key) !== undefined).length
    + (opacityField && get("opacity") !== undefined ? 1 : 0);
  const bgModCount = bgFields.filter(f => get(f.key) !== undefined).length;
  const gradModCount = (get("stops") !== undefined ? 1 : 0)
    + (get("gradient") !== undefined ? 1 : 0)
    + (middleField && !hasStopsField && get("middle") !== undefined ? 1 : 0);
  const detailModCount = detailFields.filter(f => get(f.key) !== undefined).length;

  const bgColor = (get("bg.color") as string | undefined) || "";
  const bgOn = !!bgColor || w.type === "panel";
  const gradEnabled = gradField
    ? (get("gradient") === undefined ? !!gradField.default : !!get("gradient"))
    : false;

  return (
    <div className="st-studio">
      {/* 1. 配色与不透明度 */}
      {(colorFields.length > 0 || opacityField) && (
        <StudioSection
          icon={<Palette size={13} />}
          title="配色与透明"
          badgeCount={colorModCount}
          defaultOpen
          onReset={() => clearKeys([...colorFields.map(f => f.key), ...(opacityField ? ["opacity"] : [])])}
        >
          {colorFields.length > 0 && (
            <div className="st-color-grid">
              {colorFields.map(f => (
                <ColorTile
                  key={f.key}
                  label={colorTileLabel(f)}
                  value={(get(f.key) as string | undefined) || ""}
                  onChange={c => set(f.key, c)}
                />
              ))}
            </div>
          )}
          {opacityField && (
            <StudioSlider
              label="整体不透明度"
              value={typeof get("opacity") === "number" ? Math.round((get("opacity") as number) * 100) : undefined}
              fallback={100}
              min={5}
              max={100}
              step={5}
              unit="%"
              onChange={v => set("opacity", v == null ? undefined : Number((v / 100).toFixed(2)))}
            />
          )}
        </StudioSection>
      )}

      {/* 2. 渐变色带（Photoshop / Lightroom 可打点编辑） */}
      {(hasStopsField || gradField) && (
        <StudioSection
          icon={<Sparkles size={13} />}
          title={hasStopsField ? "渐变色带" : "面积渐变"}
          badgeCount={gradModCount}
          defaultOpen={gradEnabled || w.type === "meter" || w.type === "matrix" || w.type === "cores"}
          onReset={() => clearKeys(["stops", "gradient", "middle"])}
        >
          {hasStopsField ? (
            <GradientRampEditor
              enabled={gradEnabled}
              stops={get("stops") as Stop[] | undefined}
              onToggle={b => set("gradient", b)}
              onChange={next => set("stops", next)}
            />
          ) : gradField ? (
            <div className="st-bool-row">
              <span>{gradField.label}</span>
              <TSwitch size="sm" isSelected={gradEnabled} onChange={b => set("gradient", b)} />
            </div>
          ) : null}
        </StudioSection>
      )}

      {/* 3. 底板与边框 */}
      {bgFields.length > 0 && (
        <StudioSection
          icon={<Square size={13} />}
          title="底板与边框"
          badgeCount={bgModCount}
          defaultOpen={bgOn}
          onReset={() => clearKeys(bgFields.map(f => f.key))}
        >
          <div className="st-bg-top">
            <ColorTile label="底板颜色" value={bgColor} onChange={c => set("bg.color", c)} />
            <div className="st-bg-swatches">
              {BG_SWATCHES.map(s => (
                <button
                  key={s.hex}
                  type="button"
                  className="st-bg-dot"
                  title={`${s.name} (${s.hex})`}
                  data-active={bgColor.toLowerCase() === s.hex}
                  style={{ background: s.hex }}
                  onClick={() => set("bg.color", bgColor.toLowerCase() === s.hex ? "" : s.hex)}
                />
              ))}
            </div>
          </div>

          <div className={bgOn ? "st-bg-sub" : "st-bg-sub dimmed"}>
            <StudioSlider
              label="底色不透明度"
              value={get("bg.alpha") as number | undefined}
              fallback={85}
              min={0}
              max={100}
              step={5}
              unit="%"
              onChange={v => set("bg.alpha", v)}
            />
            <StudioSlider
              label="底板圆角"
              value={get("bg.radius") as number | undefined}
              fallback={12}
              min={0}
              max={100}
              step={1}
              unit="px"
              onChange={v => set("bg.radius", v)}
            />
            {bgFields.some(f => f.key === "bg.padding") && (
              <StudioSlider
                label="内边距"
                value={get("bg.padding") as number | undefined}
                fallback={0}
                min={0}
                max={100}
                step={1}
                unit="px"
                onChange={v => set("bg.padding", v)}
              />
            )}
            <div className="st-border-pair">
              <div className="flex-1 min-w-0">
                <StudioSlider
                  label="描边宽度"
                  value={get("bg.border") as number | undefined}
                  fallback={0}
                  min={0}
                  max={12}
                  step={1}
                  unit="px"
                  onChange={v => set("bg.border", v)}
                />
              </div>
              <div className="w-[106px] flex-none">
                <ColorTile
                  label="描边色"
                  value={(get("bg.border_color") as string | undefined) || ""}
                  onChange={c => set("bg.border_color", c)}
                />
              </div>
            </div>
          </div>
        </StudioSection>
      )}

      {/* 4. 形态与细节（组件专属圆角、条粗、曲线平滑、填充等） */}
      {detailFields.length > 0 && (
        <StudioSection
          icon={<SlidersHorizontal size={13} />}
          title="形态与细节"
          badgeCount={detailModCount}
          defaultOpen
          onReset={() => clearKeys(detailFields.map(f => f.key))}
        >
          {detailFields.map(f => {
            const v = get(f.key);
            if (f.type === "bool") {
              return (
                <div key={f.key} className="st-bool-row">
                  <span>{f.label}</span>
                  <TSwitch size="sm" isSelected={v === undefined ? !!f.default : !!v} onChange={b => set(f.key, b)} />
                </div>
              );
            }
            if (f.type === "int" || f.type === "range") {
              const isPct = f.label.includes("%");
              const isPx = f.label.includes("px");
              return (
                <StudioSlider
                  key={f.key}
                  label={f.label.replace(/\s*(px|%)\s*$/i, "")}
                  value={typeof v === "number" ? v : undefined}
                  fallback={typeof f.default === "number" ? f.default : (f.min ?? 0)}
                  min={f.min ?? 0}
                  max={f.max ?? 100}
                  step={f.step ?? 1}
                  unit={isPct ? "%" : isPx ? "px" : ""}
                  onChange={n => set(f.key, n)}
                />
              );
            }
            if (f.type === "color") {
              return (
                <ColorTile
                  key={f.key}
                  label={f.label}
                  value={typeof v === "string" ? v : ""}
                  onChange={c => set(f.key, c)}
                />
              );
            }
            return null;
          })}
        </StudioSection>
      )}
    </div>
  );
}
