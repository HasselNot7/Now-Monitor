import { Palette, Square, Type, X } from "lucide-react";
import { useRef } from "react";
import type { Canvas, StyledWidget, Widget, WidgetsMeta } from "../../types";
import { DualFontPicker } from "../StudioControls";
import { hasTypography } from "../Typography";
import { StudioSection } from "./StyleEditor";

const COLOR_FIELDS: { key: string; label: string }[] = [
  { key: "color", label: "文字色" },
  { key: "label", label: "标签色" },
  { key: "accent", label: "强调色" },
  { key: "high", label: "告警色" },
  { key: "dim", label: "次要色" },
  { key: "track", label: "底轨色" },
];

function BatchColorTile({ label, value, onChange }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="st-color-tile" data-set={!!value}>
      <button
        type="button"
        className="st-color-chip"
        title={value ? `${label}：${value}` : `批量设置${label}`}
        style={value ? { background: value } : undefined}
        onClick={() => ref.current?.click()}
      />
      <input
        ref={ref}
        type="color"
        aria-label={`批量${label}`}
        className="sr-only"
        value={value || "#98c379"}
        onChange={e => onChange(e.target.value)}
      />
      <button type="button" className="st-color-meta" onClick={() => ref.current?.click()}>
        <span className="st-color-name">{label}</span>
        <span className="st-color-hex">{value ? value.toUpperCase() : "保持/默认"}</span>
      </button>
      {value && (
        <button type="button" className="st-color-clear" title={`批量清空${label}`} onClick={() => onChange("")}>
          <X size={11} />
        </button>
      )}
    </div>
  );
}

/** 多选批量样式编辑面板：按每个选中部件各自的 style_schema 安全写入，只改支持的键。 */
export function BatchStyleEditor({ widgets, canvas, meta, onChange }: {
  widgets: Widget[];
  canvas: Canvas;
  meta: WidgetsMeta | null;
  onChange: () => void;
}) {
  const supports = (w: Widget, key: string) => {
    const schema = meta?.widgets[w.type]?.style_schema;
    if (!schema) return true;
    return schema.some(f => f.key === key);
  };

  const getStyleVal = (w: Widget, key: string): unknown => {
    let cur: unknown = (w as StyledWidget).style;
    for (const p of key.split(".")) {
      if (cur && typeof cur === "object" && p in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[p];
      } else return undefined;
    }
    return cur;
  };

  const commonVal = (key: string): unknown => {
    const elig = widgets.filter(w => supports(w, key));
    if (!elig.length) return undefined;
    const first = getStyleVal(elig[0], key);
    return elig.every(w => getStyleVal(w, key) === first) ? first : undefined;
  };

  const applyStyle = (key: string, val: unknown) => {
    const parts = key.split(".");
    for (const w of widgets) {
      if (!supports(w, key)) continue;
      if (!w.style || typeof w.style !== "object") w.style = {};
      let node = w.style as Record<string, unknown>;
      for (let i = 0; i < parts.length - 1; i++) {
        const p = parts[i];
        if (!node[p] || typeof node[p] !== "object") node[p] = {};
        node = node[p] as Record<string, unknown>;
      }
      const last = parts[parts.length - 1];
      if (val === undefined || val === "") delete node[last];
      else node[last] = val;
      if (parts.length > 1) {
        const top = (w.style as Record<string, unknown>)[parts[0]];
        if (top && typeof top === "object" && !Object.keys(top as object).length) {
          delete (w.style as Record<string, unknown>)[parts[0]];
        }
      }
      if (!Object.keys(w.style).length) delete w.style;
    }
    onChange();
  };

  const availColors = COLOR_FIELDS.filter(cf => widgets.some(w => supports(w, cf.key)));
  const hasBg = widgets.some(w => supports(w, "bg.color"));
  const textWidgets = widgets.filter(w => hasTypography(w));

  const commonOpacity = commonVal("opacity");
  const commonBgColor = commonVal("bg.color");
  const commonBgAlpha = commonVal("bg.alpha");
  const commonBgRadius = commonVal("bg.radius");
  const commonBgPad = commonVal("bg.padding");
  const commonBorder = commonVal("bg.border");
  const commonBorderColor = commonVal("bg.border_color");

  const commonFont = textWidgets.length && textWidgets.every(w => w.fontFamily === textWidgets[0].fontFamily)
    ? textWidgets[0].fontFamily : undefined;
  const commonFontZh = textWidgets.length && textWidgets.every(w => w.fontZh === textWidgets[0].fontZh)
    ? textWidgets[0].fontZh : undefined;

  return (
    <div className="st-stack">
      <StudioSection
        icon={<Palette size={13} />}
        title="批量配色与透明"
        defaultOpen={false}
        onReset={() => {
          for (const cf of availColors) applyStyle(cf.key, undefined);
          applyStyle("opacity", undefined);
        }}
      >
        {!!availColors.length && (
          <div className="st-color-grid">
            {availColors.map(cf => (
              <BatchColorTile
                key={cf.key}
                label={cf.label}
                value={typeof commonVal(cf.key) === "string" ? String(commonVal(cf.key)) : ""}
                onChange={v => applyStyle(cf.key, v)}
              />
            ))}
          </div>
        )}
        <div className="st-slider-row">
          <div className="st-slider-head">
            <span className="st-slider-label">整体不透明度</span>
            <span className="st-slider-unit">
              {typeof commonOpacity === "number" ? `${Math.round(commonOpacity * 100)}%` : "混合 / 100%"}
            </span>
          </div>
          <input
            type="range"
            aria-label="批量不透明度"
            className="st-range"
            min={5}
            max={100}
            step={5}
            value={typeof commonOpacity === "number" ? Math.round(commonOpacity * 100) : 100}
            onChange={e => applyStyle("opacity", +e.target.value / 100)}
          />
        </div>
      </StudioSection>

      {hasBg && (
        <StudioSection
          icon={<Square size={13} />}
          title="批量底板与边框"
          defaultOpen={false}
          onReset={() => {
            for (const k of ["bg.color", "bg.alpha", "bg.radius", "bg.padding", "bg.border", "bg.border_color"]) {
              applyStyle(k, undefined);
            }
          }}
        >
          <BatchColorTile
            label="底色"
            value={typeof commonBgColor === "string" ? commonBgColor : ""}
            onChange={v => applyStyle("bg.color", v)}
          />
          <div className="st-slider-row">
            <div className="st-slider-head">
              <span className="st-slider-label">底色不透明度</span>
              <span className="st-slider-unit">{typeof commonBgAlpha === "number" ? `${commonBgAlpha}%` : "85%"}</span>
            </div>
            <input type="range" aria-label="批量底色不透明度" className="st-range" min={0} max={100} step={5}
              value={typeof commonBgAlpha === "number" ? commonBgAlpha : 85}
              onChange={e => applyStyle("bg.alpha", +e.target.value)} />
          </div>
          <div className="st-slider-row">
            <div className="st-slider-head">
              <span className="st-slider-label">圆角 px</span>
              <span className="st-slider-unit">{typeof commonBgRadius === "number" ? `${commonBgRadius}px` : "12px"}</span>
            </div>
            <input type="range" aria-label="批量圆角" className="st-range" min={0} max={48} step={1}
              value={typeof commonBgRadius === "number" ? commonBgRadius : 12}
              onChange={e => applyStyle("bg.radius", +e.target.value)} />
          </div>
          <div className="st-slider-row">
            <div className="st-slider-head">
              <span className="st-slider-label">内边距 px</span>
              <span className="st-slider-unit">{typeof commonBgPad === "number" ? `${commonBgPad}px` : "0px"}</span>
            </div>
            <input type="range" aria-label="批量内边距" className="st-range" min={0} max={40} step={1}
              value={typeof commonBgPad === "number" ? commonBgPad : 0}
              onChange={e => applyStyle("bg.padding", +e.target.value)} />
          </div>
          <div className="st-border-pair">
            <div className="st-slider-row flex-1">
              <div className="st-slider-head">
                <span className="st-slider-label">描边宽度</span>
                <span className="st-slider-unit">{typeof commonBorder === "number" ? `${commonBorder}px` : "0px"}</span>
              </div>
              <input type="range" aria-label="批量描边宽度" className="st-range" min={0} max={8} step={1}
                value={typeof commonBorder === "number" ? commonBorder : 0}
                onChange={e => applyStyle("bg.border", +e.target.value)} />
            </div>
            <BatchColorTile
              label="描边色"
              value={typeof commonBorderColor === "string" ? commonBorderColor : ""}
              onChange={v => applyStyle("bg.border_color", v)}
            />
          </div>
        </StudioSection>
      )}

      {textWidgets.length > 0 && (
        <StudioSection
          icon={<Type size={13} />}
          title="批量字体"
          summary={[commonFont, commonFontZh ? `中:${commonFontZh}` : ""].filter(Boolean).join(" + ") || "保持各自"}
          defaultOpen={false}
          onReset={() => {
            for (const w of textWidgets) { delete w.fontFamily; delete w.fontZh; }
            onChange();
          }}
        >
          <DualFontPicker
            font={commonFont}
            fontZh={commonFontZh}
            fallbackFont={canvas.font}
            fallbackFontZh={canvas.fontZh}
            onFont={v => {
              for (const w of textWidgets) { if (v) w.fontFamily = v; else delete w.fontFamily; }
              onChange();
            }}
            onFontZh={v => {
              for (const w of textWidgets) { if (v) w.fontZh = v; else delete w.fontZh; }
              onChange();
            }}
          />
        </StudioSection>
      )}
    </div>
  );
}
