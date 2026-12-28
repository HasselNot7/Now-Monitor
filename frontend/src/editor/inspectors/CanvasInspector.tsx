import { Typography } from "../Typography";
import { DesignControls } from "../StudioControls";
import { ArrowRightLeft, BookmarkPlus, Check, Palette, Settings2, Terminal, Trash2 } from "lucide-react";
import { useState, useRef } from "react";
import { api } from "../../api";
import { toast } from "../../lib/toast";
import { AnimatedRow } from "../../motion";
import type { OverlayConfig, WidgetsMeta } from "../../types";
import { FieldLabel, TSwitch } from "../../ui";
import { ColorInput, TF } from "../controls/FieldPrimitives";
import { StudioSection } from "./StyleEditor";

const THEME_KEY_LABELS: Record<string, string> = {
  surface: "面板", bg: "背景", text: "文字", label: "标签 / 名字", chip: "小指标名字", dim: "次要文字",
  subtext: "弱化色", bar_bg: "条轨道", bar_fill: "条填充", high: "告警色",
  prompt_user: "命令行用户名", prompt_symbol: "命令行符号",
};

export function NumberField({name, label, value, change, min}: {
  name:string; label:string; value?:number; change:(v:number)=>void; min?:number;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const drag=useRef<{x:number;base:number}|null>(null);
  return <label className="studio-number">
    <span title="左右拖动调整，按 Shift 加速"
      onPointerDown={e=>{
        if(e.button!==0 || value===undefined || e.currentTarget.closest("fieldset:disabled"))return;
        e.preventDefault();
        drag.current={x:e.clientX,base:value};e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(!d || !e.currentTarget.hasPointerCapture(e.pointerId))return;
        const next=Math.max(min??0,d.base+Math.round((e.clientX-d.x)*(e.shiftKey?10:1)));
        if(next!==value)change(next);
      }}
      onLostPointerCapture={()=>{drag.current=null;}}>{name}</span>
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

/** 画布设置面板：画布尺寸 / 全局字体与动效 / 配色主题 / 命令行装饰（全部可折叠）。 */
export function CanvasFields({ draft, onChange, meta }: {
  draft: OverlayConfig;
  onChange: () => void;
  meta: WidgetsMeta | null;
}) {
  const [themeName, setThemeName] = useState("");
  const [savingTheme, setSavingTheme] = useState(false);
  const [, bumpThemes] = useState(0);
  const theme = draft.canvas.theme;
  const isCustom = !!theme && typeof theme === "object";
  const name = typeof theme === "string" ? theme : (isCustom ? "__custom__" : "nord-console");
  const activeVars = isCustom ? (theme as Record<string, string>) : (meta?.themes[name]?.vars ?? {});
  const activeLabel = isCustom ? "自定义" : (meta?.themes[name]?.label?.split("（")[0] ?? name);
  const palette: Record<string, string> = (isCustom ? theme : {}) as Record<string, string>;
  const setTheme = (t: string | Record<string, string>) => { draft.canvas.theme = t; onChange(); };
  const setPal = (k: string, v: string) => {
    const next: Record<string, string> = { ...palette };
    if (v) next[k] = v;
    else delete next[k];
    setTheme(next);
  };
  const saveUserTheme = async () => {
    const title = themeName.trim();
    if (!title || !isCustom) return;
    setSavingTheme(true);
    try {
      const rep = await api.saveCustomTheme(title, palette);
      if (rep.saved && rep.id && rep.themes) {
        if (meta) meta.themes = rep.themes;
        bumpThemes(n => n + 1);
        setThemeName("");
        setTheme(rep.id);
        toast.success(`已保存主题：${title}`, { timeout: 2200 });
      } else {
        toast.danger("保存主题失败", { description: rep.error });
      }
    } catch {
      toast.danger("无法保存主题，请检查连接");
    } finally {
      setSavingTheme(false);
    }
  };
  const deleteUserTheme = async (id: string, label: string) => {
    if (!confirm(`删除自定义主题「${label}」？`)) return;
    const rep = await api.removeCustomTheme(id).catch(() => ({ removed: false, themes: undefined, error: "请求失败" }));
    if (rep.removed && rep.themes) {
      if (meta) meta.themes = rep.themes;
      bumpThemes(n => n + 1);
      if (name === id) setTheme("onedark");
      toast.default(`已删除主题：${label}`);
    } else {
      toast.danger("删除失败", { description: rep.error });
    }
  };
  const canvas = draft.canvas;
  const sizes = [[1920,1080],[1280,720],[1920,240],[2000,200],[1080,1920]];
  const size = canvas.w + "×" + canvas.h;
  return <section className="ins-section">
    <div className="st-stack">
      <StudioSection
        icon={<Settings2 size={13}/>}
        title="画布尺寸"
        summary={`${canvas.w} × ${canvas.h}`}
        defaultOpen={true}
      >
        <div className="studio-line justify-between">
          <span className="text-xs text-color-desc">常用尺寸</span>
          <select aria-label="尺寸预设" className="h-7 cursor-pointer rounded-md border border-white/10 bg-[#20242c] px-2 text-xs text-foreground outline-none"
            value={size} onChange={e => {
              [canvas.w,canvas.h] = e.target.value.split("×").map(Number);
              onChange();
            }}>
            {!sizes.some(pair => pair.join("×") === size) && <option value={size}>自定义</option>}
            {sizes.map(([w,h]) => <option key={w+"x"+h} value={w+"×"+h}>{w} × {h}</option>)}
          </select>
        </div>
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
      </StudioSection>

      <DesignControls canvas={canvas} onChange={onChange}/>

      <StudioSection
        icon={<Palette size={13}/>}
        title="配色主题"
        defaultOpen={false}
        summary={<>
          <span className="theme-swatches" aria-hidden="true">
            <i style={{background: activeVars.bg || "#21252b"}}/>
            <i style={{background: activeVars.bar_fill || "#98c379"}}/>
            <i style={{background: activeVars.label || "#e5c07b"}}/>
          </span>
          <span>{activeLabel}</span>
        </>}
      >
        <div className="theme-grid">
          {Object.entries(meta?.themes ?? {}).map(([id,t]) => {
            const c = t.vars;
            return <div key={id} className="relative group">
              <button className="w-full" aria-pressed={id === name} onClick={() => setTheme(id)} title={t.label}>
                <svg viewBox="0 0 126 56" style={{background:c.bg}} aria-hidden="true">
                  <text x="10" y="18" fill={c.label} fontSize="9" fontWeight="650">CPU</text>
                  <text x="10" y="38" fill={c.text} fontSize="16" fontWeight="650">42%</text>
                  <path d="M54 37 L61 30 L68 34 L75 18 L82 29 L90 22 L97 28 L105 12 L115 20 L115 39 L54 39 Z" fill={c.bar_fill} opacity=".16"/>
                  <path d="M54 37 L61 30 L68 34 L75 18 L82 29 L90 22 L97 28 L105 12 L115 20" stroke={c.bar_fill} strokeWidth="1.8" strokeLinejoin="round" fill="none"/>
                  <rect x="10" y="45" width="105" height="3" rx="1.5" fill={c.bar_bg}/>
                  <rect x="10" y="45" width="44" height="3" rx="1.5" fill={c.bar_fill}/>
                </svg>
                <span>{t.label.split("（")[0]}{id===name && <Check size={13}/>}</span>
              </button>
              {t.source === "user" && <button type="button" title={`删除主题「${t.label}」`}
                onClick={e => { e.stopPropagation(); void deleteUserTheme(id, t.label); }}
                className="absolute right-1.5 top-1.5 hidden size-5 place-items-center rounded bg-black/70 text-default-400 hover:text-danger group-hover:grid">
                <Trash2 size={11}/>
              </button>}
            </div>;
          })}
        </div>
        <button className="studio-btn subtle" aria-pressed={isCustom} onClick={() => {
          if (!isCustom) setTheme({...meta?.themes[name]?.vars});
        }}>自定义色板</button>
        {isCustom && <>
          <div className="studio-line">
            <input className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#141820] px-2 py-1 text-xs text-foreground outline-none"
              maxLength={30} placeholder="输入名称另存为我的主题" value={themeName}
              onChange={e => setThemeName(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) void saveUserTheme(); }}/>
            <button type="button" className="studio-btn subtle shrink-0" disabled={!themeName.trim() || savingTheme}
              onClick={() => void saveUserTheme()}><BookmarkPlus size={13}/>存为主题</button>
          </div>
          {Object.entries(THEME_KEY_LABELS).map(([k,label]) =>
            <div key={k} className="studio-line justify-between">{label}
              <ColorInput value={palette[k] ?? ""} onChange={v => setPal(k,v)}/>
            </div>)}
        </>}
      </StudioSection>

      <StudioSection
        icon={<Terminal size={13}/>}
        title="命令行装饰"
        summary={draft.prompt ? "已开启" : "已关闭"}
        defaultOpen={false}
      >
        <PromptBar draft={draft} onChange={onChange} compact/>
      </StudioSection>
    </div>
  </section>;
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
        {draft.prompt && <details>
          <summary className="cursor-pointer">命令行分区排版</summary>
          <Typography w={{type:"prompt", typography:draft.prompt.typography}} onChange={formats=>{
            if(draft.prompt) draft.prompt.typography=formats;
            onChange();
          }}/>
        </details>}
      </AnimatedRow>
    </div>
  );
}
