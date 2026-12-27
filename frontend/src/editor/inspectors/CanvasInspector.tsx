import { ArrowRightLeft, Check, Palette, Settings2, Terminal } from "lucide-react";
import { useState } from "react";
import { AnimatedRow } from "../../motion";
import type { OverlayConfig, WidgetsMeta } from "../../types";
import { FieldLabel, TSwitch } from "../../ui";
import { ColorInput, TF } from "../controls/FieldPrimitives";

const THEME_KEY_LABELS: Record<string, string> = {
  bg: "背景", text: "文字", label: "标签 / 名字", chip: "小指标名字", dim: "次要文字",
  subtext: "弱化色", bar_bg: "条轨道", bar_fill: "条填充", high: "告警色",
  prompt_user: "命令行用户名", prompt_symbol: "命令行符号",
};

export function NumberField({name, label, value, change, min}: {
  name:string; label:string; value?:number; change:(v:number)=>void; min?:number;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  return <label className="studio-number">
    <span>{name}</span>
    <input type="number" aria-label={label} min={min} placeholder="自动" value={editing ?? value ?? ""}
      onBlur={() => setEditing(null)}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onChange={e => {
        const raw = e.target.value, v = e.target.valueAsNumber;
        setEditing(raw);
        if (Number.isFinite(v) && (min === undefined || v >= min)) change(Math.round(v));
      }}/>
  </label>;
}

/** 画布设置面板：配色主题 / 自定义色板 / 画布宽高 / 背景透明。 */
export function CanvasFields({ draft, onChange, meta }: {
  draft: OverlayConfig;
  onChange: () => void;
  meta: WidgetsMeta | null;
}) {
  const theme = draft.canvas.theme;
  const isCustom = !!theme && typeof theme === "object";
  const name = typeof theme === "string" ? theme : (isCustom ? "__custom__" : "nord-console");
  const palette: Record<string, string> = (isCustom ? theme : {}) as Record<string, string>;
  const setTheme = (t: string | Record<string, string>) => { draft.canvas.theme = t; onChange(); };
  const setPal = (k: string, v: string) => {
    const next: Record<string, string> = { ...palette };
    if (v) next[k] = v;
    else delete next[k];
    setTheme(next);
  };
  const canvas = draft.canvas;
  const sizes = [[1920,1080],[1280,720],[1920,240],[2000,200],[1080,1920]];
  const size = canvas.w + "×" + canvas.h;
  return <>
    <section className="ins-section">
      <h3><Settings2 size={15}/>画布尺寸
        <select aria-label="尺寸预设" value={size} onChange={e => {
          [canvas.w,canvas.h] = e.target.value.split("×").map(Number);
          onChange();
        }}>
          {!sizes.some(pair => pair.join("×") === size) && <option value={size}>自定义</option>}
          {sizes.map(([w,h]) => <option key={w+"x"+h} value={w+"×"+h}>{w} × {h}</option>)}
        </select>
      </h3>
      <div className="size-pair">
        <NumberField name="W" label="叠加层宽" min={1} value={canvas.w} change={v=>{canvas.w=v;onChange();}}/>
        <button className="studio-btn" title="交换宽高" onClick={()=>{[canvas.w,canvas.h]=[canvas.h,canvas.w];onChange();}}><ArrowRightLeft/></button>
        <NumberField name="H" label="叠加层高" min={1} value={canvas.h} change={v=>{canvas.h=v;onChange();}}/>
      </div>
      <div className="studio-line justify-between">
        <span title="区间统计、表头和时钟星期">标签语言</span>
        <div className="studio-line" role="group" aria-label="画布标签语言">
          {(["zh","en"] as const).map(lang => <button key={lang} type="button" className="studio-btn"
            aria-pressed={(canvas.language ?? "zh") === lang}
            onClick={() => {canvas.language = lang; onChange();}}>{lang === "zh" ? "中文" : "English"}</button>)}
        </div>
      </div>
      <div className="studio-line justify-between">透明背景
        <TSwitch size="sm" aria-label="背景透明" isSelected={!!canvas.transparent}
          onChange={v => { if(v) canvas.transparent=true; else delete canvas.transparent; onChange(); }}/>
      </div>
    </section>
    <section className="ins-section">
      <h3><Palette size={15}/>配色主题</h3>
      <div className="theme-grid">
        {Object.entries(meta?.themes ?? {}).map(([id,t]) => {
          const c = t.vars;
          return <button key={id} aria-pressed={id === name} onClick={() => setTheme(id)} title={t.label}>
            <svg viewBox="0 0 126 56" style={{background:c.bg}} aria-hidden="true">
              <text x="10" y="18" fill={c.label} fontSize="9" fontWeight="650">CPU</text>
              <text x="10" y="38" fill={c.text} fontSize="16" fontWeight="650">42%</text>
              <path d="M54 37 L61 30 L68 34 L75 18 L82 29 L90 22 L97 28 L105 12 L115 20 L115 39 L54 39 Z" fill={c.bar_fill} opacity=".16"/>
              <path d="M54 37 L61 30 L68 34 L75 18 L82 29 L90 22 L97 28 L105 12 L115 20" stroke={c.bar_fill} strokeWidth="1.8" strokeLinejoin="round" fill="none"/>
              <rect x="10" y="45" width="105" height="3" rx="1.5" fill={c.bar_bg}/>
              <rect x="10" y="45" width="44" height="3" rx="1.5" fill={c.bar_fill}/>
            </svg>
            <span>{t.label.split("（")[0]}{id===name && <Check size={13}/>}</span>
          </button>;
        })}
      </div>
      <button className="studio-btn subtle" aria-pressed={isCustom} onClick={() => {
        if (!isCustom) setTheme({...meta?.themes[name]?.vars});
      }}>自定义色板</button>
      {isCustom && Object.entries(THEME_KEY_LABELS).map(([k,label]) =>
        <div key={k} className="studio-line justify-between">{label}
          <ColorInput value={palette[k] ?? ""} onChange={v => setPal(k,v)}/>
        </div>)}
    </section>
    <section className="ins-section">
      <h3><Terminal size={15}/>命令行装饰</h3>
      <PromptBar draft={draft} onChange={onChange}/>
    </section>
  </>;
}

/** 顶部装饰命令行设置。 */
export function PromptBar({ draft, onChange, compact }: {
  draft: OverlayConfig;
  onChange: () => void;
  compact?: boolean;
}) {
  const toggle = (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col gap-[2px]">
        <span className="text-[15px] font-medium text-foreground">显示命令行</span>
      </div>
      <TSwitch size="sm" aria-label="显示顶部命令行装饰"
        isSelected={!!draft.prompt}
        onChange={b => {
          if (b) {
            draft.prompt = { user: "streamer@pc", cmd: "./sysmon --source=aida64 --interval=1s", cursor: true, size: 19 };
          } else {
            delete draft.prompt;
          }
          onChange();
        }} />
    </div>
  );
  const fields = (
    <>
      <div className="flex flex-col gap-2">
        <FieldLabel>用户@主机</FieldLabel>
        <TF aria-label="命令行用户"
          className="w-full"
          value={draft.prompt?.user ?? ""}
          onChange={v => { draft.prompt!.user = v; onChange(); }} />
      </div>
      <div className="flex flex-col gap-2">
        <FieldLabel>命令行文本</FieldLabel>
        <TF aria-label="命令行文本"
          className="w-full"
          value={draft.prompt?.cmd ?? ""}
          onChange={v => { draft.prompt!.cmd = v; onChange(); }} />
      </div>
      <div className="flex flex-col gap-2">
        <FieldLabel>命令行字号</FieldLabel>
        <TF aria-label="命令行字号" type="number" className="w-full"
          value={String(draft.prompt?.size ?? 19)}
          onChange={v => { draft.prompt!.size = +v || 19; onChange(); }} />
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-[15px] font-medium text-foreground">闪烁光标</span>
        <TSwitch size="sm" aria-label="闪烁光标"
          isSelected={draft.prompt?.cursor ?? true}
          onChange={b => { draft.prompt!.cursor = b; onChange(); }} />
      </div>
    </>
  );
  return (
    <div className={`mt-2 flex flex-col ${compact ? "gap-4" : "gap-5"}`}>
      {toggle}
      <AnimatedRow show={!!draft.prompt}>
        <div className="flex flex-col gap-4">{fields}</div>
      </AnimatedRow>
    </div>
  );
}
