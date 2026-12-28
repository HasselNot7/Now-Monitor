import { useEffect, useState } from "react";
import { ALargeSmall, Bold, Italic, Minus, Palette, Plus, RotateCcw, Type } from "lucide-react";
import type { Canvas, TextFormat, Widget } from "../types";
import { ColorInput } from "./controls/FieldPrimitives";
import { DualFontPicker, previewFontStack } from "./StudioControls";
import { StudioSection } from "./inspectors/StyleEditor";

const labels: Record<string, string> = {
  user: "用户", symbol: "符号", command: "命令", body: "正文", label: "标签", caption: "标题",
  value: "数值", unit: "单位", suffix: "后缀", time: "时间", date: "日期", header: "表头",
  index: "编号", tag: "右侧注释", sub: "副指标", bracket: "进度条括号", separator: "分隔符",
  peak: "峰值", rate: "读写速率", temp: "温度",
};
const SAMPLES: Record<string, string> = {
  value: "68%", unit: "°C / GHz", label: "CPU / 处理器", caption: "PROCESSOR",
  body: "CPU 温度 54 °C", time: "14:32:08", date: "2026.12.28 周一",
  header: "名称 / 数值", index: "01", tag: "LIVE", sub: "4.80 GHz · 65 W",
  rate: "412 MB/s", temp: "49 °C", peak: "82%", separator: "•  /  •",
  user: "now@pc", symbol: ">", command: "./monitor", suffix: "/s", bracket: "[ ]",
};
const WEIGHTS: [number, string][] = [
  [300, "细"], [400, "常规"], [500, "中等"], [600, "半粗"], [700, "粗体"], [800, "特粗"],
];
const QUICK_COLORS = [
  { hex: "#dcdfe4", name: "浅白" },
  { hex: "#7f848e", name: "柔和灰" },
  { hex: "#98c379", name: "鼠尾草绿" },
  { hex: "#61afef", name: "钢蓝" },
  { hex: "#e5c07b", name: "暖砂黄" },
  { hex: "#e06c75", name: "珊瑚红" },
  { hex: "#c678dd", name: "柔紫" },
];

const reading = "label value unit", dial = "caption value unit", text = "body value unit";
const roles: Record<string, string> = {
  prompt: "user symbol command", stat: reading, gauge: reading, meter: reading, trend: reading,
  chips: reading, multispark: reading, range: reading, value: reading + " suffix",
  table: "header " + reading, cards: reading + " sub bracket", light: "label",
  clock: "time date", timer: "label time", frame: "index label tag", disks: "label rate temp",
  alertbar: "body", text, badge: text, ticker: text + " separator",
  liquid: dial, needle: dial, orbit: dial, fan: dial, rings: "caption " + reading,
  radar: "caption " + reading, cores: reading, seven: "value unit", spark: "peak",
};
export const hasTypography = (w: Widget) => !!roles[w.type];

type Target = Widget | { type: "prompt"; typography?: Record<string, TextFormat> };
function positions(w: Target, role: string) {
  if (w.type === "range") return ["最低", "平均", "最高"];
  if (w.type === "cores") return Array.from({ length: w.limit ?? 64 }, (_, i) => "C" + ((w.offset ?? 0) + i));
  if (w.type === "table" && role === "header") return (w.cols ?? ["label", "value", "bar"]).map(String);
  if (w.type === "alertbar") return [];
  if (role === "caption" || role === "separator") return [];
  if (w.type === "text" || w.type === "ticker" || w.type === "badge") {
    const tokens = (w.text || "").split(/(\{[^{}]+\})/).filter(Boolean);
    return tokens.filter(t => t.startsWith("{") !== (role === "body"));
  }
  const rows = "items" in w ? w.items : "metrics" in w
    ? (Array.isArray(w.metrics) ? w.metrics : w.metrics?.metrics) : [];
  if (!Array.isArray(rows)) return [];
  const names = rows.map((r: unknown, i) => {
    if (typeof r === "string") return r;
    const row = r as { label?: string; metric?: string };
    return row?.label || row?.metric || "第 " + (i + 1) + " 项";
  });
  return role === "bracket" ? names.flatMap(n => [n + " 左", n + " 右"]) : names;
}

function StepperSlider({
  label, value, fallback, min, max, sliderMin, sliderMax, step, defaultStepVal, onChange,
}: {
  label: string;
  value?: number;
  fallback?: number;
  min: number;
  max: number;
  sliderMin: number;
  sliderMax: number;
  step: number;
  defaultStepVal: number;
  onChange: (v: number | undefined) => void;
}) {
  const [textVal, setTextVal] = useState(value == null ? "" : String(value));
  useEffect(() => { setTextVal(value == null ? "" : String(value)); }, [value]);

  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n / step) * step));
  const bump = (dir: 1 | -1) => {
    const base = value ?? fallback ?? defaultStepVal;
    onChange(clamp(base + dir * step));
  };
  const sliderVal = Math.max(sliderMin, Math.min(sliderMax, value ?? fallback ?? defaultStepVal));

  return <div className="typo-metric-field">
    <div className="typo-field-head">
      <span>{label}</span>
      {value != null && <button type="button" className="typo-clear-btn" onClick={() => onChange(undefined)}>自动</button>}
    </div>
    <div className="typo-stepper-row">
      <div className="typo-stepper">
        <button type="button" title={`减小 ${step}`} onClick={() => bump(-1)}><Minus size={12} /></button>
        <input
          type="number"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          placeholder={fallback != null ? String(fallback) : "自动"}
          value={textVal}
          onChange={e => {
            const raw = e.target.value;
            setTextVal(raw);
            if (!raw.trim()) { onChange(undefined); return; }
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
          }}
          onBlur={() => setTextVal(value == null ? "" : String(value))}
        />
        <button type="button" title={`增大 ${step}`} onClick={() => bump(1)}><Plus size={12} /></button>
      </div>
      <input
        type="range"
        className="typo-range"
        aria-label={`${label} 滑杆`}
        min={sliderMin}
        max={sliderMax}
        step={step}
        value={sliderVal}
        onChange={e => onChange(+e.target.value)}
      />
    </div>
  </div>;
}

export function Typography({ w, canvas, onChange }: {
  w: Target;
  canvas?: Canvas;
  onChange: (formats?: Record<string, TextFormat>) => void;
}) {
  const fields = roles[w.type].split(" ");
  const [choice, choose] = useState(fields[0]);
  const [slot, setSlot] = useState("");
  const role = fields.includes(choice) ? choice : fields[0];
  const names = positions(w, role);
  const key = role + (names.length > 1 && Number(slot) < names.length ? slot : "");
  const fmt = w.typography?.[key] || {};
  const parent = key === role ? {} : (w.typography?.[role] || {});
  const totalCustomized = Object.keys(w.typography || {}).length;

  function save(next: TextFormat) {
    const map = { ...w.typography };
    if (Object.values(next).some(v => v != null)) map[key] = next;
    else delete map[key];
    if (Object.keys(map).length) w.typography = map;
    else delete w.typography;
    onChange(w.typography);
  }
  function change(k: keyof TextFormat, v: string | number | boolean | undefined) {
    const next = { ...fmt, [k]: v };
    if (v == null || v === "") delete next[k];
    save(next);
  }
  function clearAll() {
    delete w.typography;
    onChange(undefined);
  }

  const inheritFont = parent.font ?? ("fontFamily" in w ? w.fontFamily : undefined) ?? canvas?.font;
  const inheritFontZh = parent.fontZh ?? ("fontZh" in w ? w.fontZh : undefined) ?? canvas?.fontZh;
  const effFont = fmt.font ?? inheritFont;
  const effFontZh = fmt.fontZh ?? inheritFontZh;
  const effStack = previewFontStack(effFont, effFontZh);
  const effSize = fmt.size ?? parent.size;
  const effWeight = fmt.weight ?? parent.weight;
  const effItalic = fmt.italic ?? parent.italic;
  const effSpacing = fmt.spacing ?? parent.spacing;
  const effColor = fmt.color ?? parent.color;
  const previewSize = effSize ? Math.max(12, Math.min(30, effSize)) : 18;
  const sampleText = SAMPLES[role] || "监控读数 68%";
  const fontBadge = [effFont, effFontZh ? `中:${effFontZh}` : ""].filter(Boolean).join(" + ") || "默认字体";

  return <section className="ins-section instrument-controls typo-panel">
    <header>
      <span>文字排版</span>
      <div className="typo-head-actions">
        <button type="button" className="studio-btn subtle" disabled={!w.typography?.[key]} onClick={() => save({})}>
          <RotateCcw size={12} />重置此处
        </button>
        {totalCustomized > 1 && <button type="button" className="studio-btn subtle" onClick={clearAll}>
          清空全部
        </button>}
      </div>
    </header>

    {/* 实时预览卡：同步反映字体 / 字号 / 字重 / 字形 / 字距 / 颜色 */}
    <div className="typo-preview">
      <div className="typo-preview-meta">
        <span>{labels[role]}{key !== role && names[Number(slot)] ? ` · ${names[Number(slot)]}` : ""}</span>
        <span>{fontBadge}{effSize ? ` · ${effSize}px` : ""}{effWeight ? ` · ${effWeight}` : ""}</span>
      </div>
      <div
        className="typo-preview-sample"
        style={{
          fontFamily: effStack || undefined,
          fontSize: previewSize + "px",
          fontWeight: effWeight ?? 600,
          fontStyle: effItalic === true ? "italic" : "normal",
          letterSpacing: effSpacing != null ? effSpacing + "px" : undefined,
          color: effColor || undefined,
        }}
      >
        {sampleText}
      </div>
    </div>

    {/* 文字位置切换 */}
    <div className="type-roles">
      {fields.map(r => {
        const customized = Object.keys(w.typography || {}).some(
          k => k === r || (k.startsWith(r) && /^\d+$/.test(k.slice(r.length))),
        );
        return <button
          key={r}
          type="button"
          className="studio-btn"
          aria-pressed={r === role}
          onClick={() => { choose(r); setSlot(""); }}
        >
          <span>{labels[r]}</span>
          {customized && <i className="typo-dot" aria-hidden="true" />}
        </button>;
      })}
    </div>

    {names.length > 1 && <label>应用到
      <select value={key.slice(role.length)} onChange={e => setSlot(e.target.value)}>
        <option value="">全部{labels[role]}</option>
        {names.map((n, i) => <option key={i} value={i}>{i + 1} · {n}{w.typography?.[role + i] ? " ✓" : ""}</option>)}
      </select>
    </label>}

    <div className="st-stack">
      <StudioSection
        icon={<Type size={13} />}
        title="字体"
        summary={[fmt.font, fmt.fontZh ? `中:${fmt.fontZh}` : ""].filter(Boolean).join(" + ") || "跟随默认"}
        badgeCount={(fmt.font ? 1 : 0) + (fmt.fontZh ? 1 : 0)}
        defaultOpen={false}
        onReset={() => {
          const next = { ...fmt };
          delete next.font; delete next.fontZh;
          save(next);
        }}
      >
        <DualFontPicker
          font={fmt.font}
          fontZh={fmt.fontZh}
          fallbackFont={inheritFont}
          fallbackFontZh={inheritFontZh}
          showSample={false}
          onFont={v => change("font", v)}
          onFontZh={v => change("fontZh", v)}
        />
      </StudioSection>

      <StudioSection
        icon={<ALargeSmall size={13} />}
        title="字号与字距"
        summary={fmt.size != null ? `${fmt.size}px${fmt.spacing != null ? ` · ${fmt.spacing}px` : ""}` : (fmt.spacing != null ? `字距 ${fmt.spacing}px` : "自动")}
        badgeCount={(fmt.size != null ? 1 : 0) + (fmt.spacing != null ? 1 : 0)}
        defaultOpen={true}
        onReset={() => {
          const next = { ...fmt };
          delete next.size; delete next.spacing;
          save(next);
        }}
      >
        <StepperSlider
          label="字号 px"
          value={fmt.size}
          fallback={parent.size}
          min={1}
          max={512}
          sliderMin={8}
          sliderMax={72}
          step={1}
          defaultStepVal={16}
          onChange={v => change("size", v)}
        />
        <StepperSlider
          label="字距 px"
          value={fmt.spacing}
          fallback={parent.spacing}
          min={-10}
          max={50}
          sliderMin={-4}
          sliderMax={12}
          step={0.5}
          defaultStepVal={0}
          onChange={v => change("spacing", v)}
        />
      </StudioSection>

      <StudioSection
        icon={<Bold size={13} />}
        title="字重与字形"
        summary={[
          fmt.weight != null ? (WEIGHTS.find(([v]) => v === fmt.weight)?.[1] ?? String(fmt.weight)) : "",
          fmt.italic === true ? "斜体" : fmt.italic === false ? "正体" : "",
        ].filter(Boolean).join(" · ") || "默认"}
        badgeCount={(fmt.weight != null ? 1 : 0) + (fmt.italic !== undefined ? 1 : 0)}
        defaultOpen={false}
        onReset={() => {
          const next = { ...fmt };
          delete next.weight; delete next.italic;
          save(next);
        }}
      >
        <div className="typo-metric-field">
          <div className="typo-field-head">
            <span>字重</span>
            {fmt.weight != null && <button type="button" className="typo-clear-btn" onClick={() => change("weight", undefined)}>默认</button>}
          </div>
          <div className="typo-seg-grid cols-3">
            {WEIGHTS.map(([val, title]) => <button
              key={val}
              type="button"
              className="typo-seg-btn"
              aria-pressed={fmt.weight === val}
              style={{ fontWeight: val }}
              onClick={() => change("weight", fmt.weight === val ? undefined : val)}
            >
              {title}
            </button>)}
          </div>
        </div>

        <div className="typo-metric-field">
          <div className="typo-field-head">
            <span>字形</span>
          </div>
          <div className="typo-seg-grid cols-3">
            <button type="button" className="typo-seg-btn" aria-pressed={fmt.italic === undefined} onClick={() => change("italic", undefined)}>默认</button>
            <button type="button" className="typo-seg-btn" aria-pressed={fmt.italic === false} onClick={() => change("italic", false)}>正体</button>
            <button type="button" className="typo-seg-btn" aria-pressed={fmt.italic === true} onClick={() => change("italic", true)}><Italic size={12} />斜体</button>
          </div>
        </div>
      </StudioSection>

      <StudioSection
        icon={<Palette size={13} />}
        title="文字颜色"
        summary={fmt.color ? <><i className="st-sec-dot" style={{ background: fmt.color }} /><span>{fmt.color.toUpperCase()}</span></> : "默认"}
        badgeCount={fmt.color ? 1 : 0}
        defaultOpen={false}
        onReset={() => change("color", undefined)}
      >
        <div className="typo-color-row">
          <div className="typo-swatches">
            {QUICK_COLORS.map(sw => <button
              key={sw.hex}
              type="button"
              className="typo-swatch"
              title={`${sw.name} (${sw.hex})`}
              aria-pressed={fmt.color?.toLowerCase() === sw.hex}
              style={{ background: sw.hex }}
              onClick={() => change("color", fmt.color?.toLowerCase() === sw.hex ? undefined : sw.hex)}
            />)}
          </div>
          <ColorInput value={fmt.color || ""} onChange={c => change("color", c)} />
        </div>
      </StudioSection>
    </div>

    <p>留空沿用上层设置；单个位置优先于整组，单位默认跟随数值。{w.type === "seven" ? "自定义数值样式后改用字体显示。" : ""}</p>
  </section>;
}
