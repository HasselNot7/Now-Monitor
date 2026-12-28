import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDown, ArrowUp, Beaker, Check, ChevronDown, Copy, ClipboardPaste, Gauge, Layers, Plus, Search, Trash2, Type, X } from "lucide-react";
import { api } from "../api";
import type { Canvas, Metric, Simulation, StyleField, Trigger, Widget } from "../types";
import { ColorInput, MetricSelect } from "./controls/FieldPrimitives";
import { StudioSection } from "./inspectors/StyleEditor";
import "./instruments.css";

type Edit = {w: Widget; onChange:()=>void};
type DataEdit = Edit & {metrics: Metric[]};
export interface SimulationProps {
  simulation:Simulation|null;
  setSimulation:(s:Simulation|null)=>void;
  metrics:Metric[];
}

const modes = {idle:"待机",game:"游戏",full:"满载",hot:"高温"};
export function SimulationPanel({simulation:s,setSimulation:set,metrics}:SimulationProps) {
  const [open,toggle]=useState(false);
  const [chosen,choose]=useState("");
  const panel=useRef<HTMLDivElement>(null);
  const metric=metrics.find(m=>m.out===chosen) || metrics.find(m=>m.out);
  const path=metric?.out;
  const value=path?s?.values[path]:undefined;
  const update=(id:string,v:number|null|undefined)=>{
    if(!s) return;
    const values={...s.values};
    if(v===undefined) delete values[id]; else values[id]=v;
    set({...s,values});
  };
  useEffect(()=>{
    if(!open) return;
    const outside=(e:MouseEvent)=>{if(!panel.current?.contains(e.target as Node))toggle(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")toggle(false);};
    window.addEventListener("mousedown",outside);window.addEventListener("keydown",escape);
    return ()=>{window.removeEventListener("mousedown",outside);window.removeEventListener("keydown",escape);};
  },[open]);
  return <div className="sim-control relative" ref={panel}>
    <button className="studio-btn" title="模拟数据" aria-pressed={!!s} aria-expanded={open} onClick={()=>toggle(!open)}>
      <Beaker/><span>{s?"模拟 · "+modes[s.mode]:"模拟"}</span>
    </button>
    {open && <div className="studio-pop sim-panel instrument-controls">
      <header>数据预览<button title="关闭模拟面板" onClick={()=>toggle(false)}><X size={16}/></button></header>
      <p>只影响编辑器。发布后，OBS 始终读取真实数据。</p>
      <div className="sim-modes">
        {(Object.keys(modes) as Simulation["mode"][]).map(k=><button key={k} className="studio-btn subtle"
          aria-pressed={s?.mode===k} onClick={()=>set({mode:k,values:{}})}>{modes[k]}</button>)}
      </div>
      {!!s && path && <>
        <label>手动覆盖
          <select value={path} aria-label="模拟指标" onChange={e=>choose(e.target.value)}>
            {metrics.filter(m=>m.out).map(m=><option key={m.out} value={m.out!}>{m.name} · {m.out}</option>)}
          </select>
        </label>
        <div className="studio-line">
          <input type="number" key={s.mode+path+(value===null?"missing":"")} step="any" aria-label="模拟读数"
            placeholder="输入任意读数" value={value??""} onChange={e=>update(path,Number.isFinite(e.target.valueAsNumber)?e.target.valueAsNumber:undefined)}/>
          {metric?.unit}
          <button className="studio-btn subtle" aria-pressed={value===null} onClick={()=>update(path,null)}>缺失</button>
        </div>
        <input aria-label="模拟滑杆" type="range" min="0" max={metric?.unit==="%"?100:Math.max(120,Math.abs(value??0),path.includes("rpm")?3000:500)}
          value={Math.max(0,value??0)} onChange={e=>update(path,+e.target.value)}/>
        {Object.entries(s.values).map(([k,v])=><div key={k} className="override-line">
          <button onClick={()=>choose(k)}>{k}</button><b>{v??"缺失"}</b>
          <button title="清除覆盖" onClick={()=>update(k,undefined)}><X size={14}/></button>
        </div>)}
      </>}
      <button className="studio-btn subtle" disabled={!s} onClick={()=>{set(null);toggle(false);}}><Activity/>返回实时数据</button>
    </div>}
  </div>;
}

const FALLBACK_FONTS = [
  "Inter", "JetBrains Mono", "Segoe UI", "Cascadia Mono",
  "Consolas", "Bahnschrift", "Arial", "Georgia", "Microsoft YaHei",
];
const FALLBACK_ZH_FONTS = ["Microsoft YaHei", "Noto Sans SC", "SimHei"];
const CJK_RANGE = "U+2E80-2EFF, U+3000-303F, U+3400-4DBF, U+4E00-9FFF, U+F900-FAFF, U+FE30-FE4F, U+FF00-FFEF";

type FontsCatalog = { recommended: string[]; recommended_zh?: string[]; system: string[] };
let fontsCache: FontsCatalog | null = null;
let fontsPending: Promise<FontsCatalog> | null = null;

function loadFonts() {
  if (fontsCache) return Promise.resolve(fontsCache);
  if (!fontsPending) {
    fontsPending = api.fonts()
      .then(res => { fontsCache = res; return res; })
      .catch(() => ({ recommended: FALLBACK_FONTS, recommended_zh: FALLBACK_ZH_FONTS, system: FALLBACK_FONTS }));
  }
  return fontsPending;
}

const previewCjkAliases = new Map<string, string>();
let previewCjkStyle: HTMLStyleElement | null = null;

/** 为编辑器预览区注册 CJK unicode-range 字体别名，使中英文双字体实时预览与画布完全一致。 */
export function previewFontStack(latin?: string, zh?: string): string | undefined {
  if (!latin && !zh) return undefined;
  const parts: string[] = [];
  if (zh) {
    let alias = previewCjkAliases.get(zh);
    if (!alias) {
      alias = "studio-cjk-" + previewCjkAliases.size;
      previewCjkAliases.set(zh, alias);
      if (!previewCjkStyle) {
        previewCjkStyle = document.createElement("style");
        document.head.appendChild(previewCjkStyle);
      }
      const q = JSON.stringify(zh);
      const qMed = JSON.stringify(zh + " Medium");
      const qBold = JSON.stringify(zh + " Bold");
      previewCjkStyle.textContent +=
        `@font-face{font-family:${JSON.stringify(alias)};src:local(${q});font-weight:100 499;unicode-range:${CJK_RANGE};}` +
        `@font-face{font-family:${JSON.stringify(alias)};src:local(${qMed}),local(${q});font-weight:500 599;unicode-range:${CJK_RANGE};}` +
        `@font-face{font-family:${JSON.stringify(alias)};src:local(${qBold}),local(${q});font-weight:600 900;unicode-range:${CJK_RANGE};}`;
    }
    parts.push(JSON.stringify(alias));
  }
  if (latin) parts.push(JSON.stringify(latin));
  if (zh) parts.push(JSON.stringify(zh));
  parts.push('"Inter"', '"Noto Sans SC"', "sans-serif");
  return parts.join(", ");
}

export function FontPicker({
  value, set, fallback, label = "字体", kind = "latin", showSample = true,
}: {
  value?: string;
  set: (v: string) => void;
  fallback?: string;
  label?: string;
  kind?: "latin" | "zh";
  showSample?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<FontsCatalog>(() =>
    fontsCache ?? { recommended: FALLBACK_FONTS, recommended_zh: FALLBACK_ZH_FONTS, system: [] });
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void loadFonts().then(res => { if (alive) setCatalog(res); });
    const t = requestAnimationFrame(() => inputRef.current?.focus());
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      cancelAnimationFrame(t);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const baseRec = kind === "zh"
    ? (catalog.recommended_zh?.length ? catalog.recommended_zh : FALLBACK_ZH_FONTS)
    : (catalog.recommended.length ? catalog.recommended : FALLBACK_FONTS);

  const recList = useMemo(
    () => (q ? baseRec.filter(f => f.toLowerCase().includes(q)) : baseRec),
    [baseRec, q],
  );

  const sysList = useMemo(() => {
    const recSet = new Set(baseRec.map(f => f.toLowerCase()));
    const rest = catalog.system.filter(f => !recSet.has(f.toLowerCase()));
    return q ? rest.filter(f => f.toLowerCase().includes(q)) : rest;
  }, [catalog.system, baseRec, q]);

  const exactHit = useMemo(() => {
    if (!q) return true;
    return recList.some(f => f.toLowerCase() === q) || sysList.some(f => f.toLowerCase() === q);
  }, [q, recList, sysList]);

  const pick = (name: string) => {
    set(name);
    setOpen(false);
    setQuery("");
  };

  const displayFont = value || fallback;
  const sampleGlyph = kind === "zh" ? "中文" : "46%";

  return <div className="font-picker" ref={wrapRef}>
    <div className="typo-field-head">
      <span>{label}</span>
      {value && <button type="button" className="typo-clear-btn" onClick={() => set("")}>恢复默认</button>}
    </div>
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      className="font-trigger"
      onClick={() => setOpen(v => !v)}
    >
      <span className={value ? "font-trigger-val" : "font-trigger-empty"} style={displayFont ? { fontFamily: displayFont } : undefined}>
        {value || (fallback ? `继承 · ${fallback}` : "跟随默认")}
      </span>
      <ChevronDown size={14} className={open ? "font-chev open" : "font-chev"} />
    </button>

    {open && <div className="font-popover" role="listbox" aria-label={`${label}列表`}>
      <div className="font-search-row">
        <Search size={13} className="font-search-ic" />
        <input
          ref={inputRef}
          className="font-search-input"
          aria-label={`搜索${label}`}
          placeholder={kind === "zh" ? "搜索中文字体（如 MiSans / 微软雅黑 / 黑体）" : "搜索英文字体（如 Inter / JetBrains / Consolas）"}
          maxLength={80}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter") {
              e.preventDefault();
              const typed = query.trim();
              if (!typed) return;
              if (recList.length && !exactHit && recList.length + sysList.length === 1) pick(recList[0]);
              else if (sysList.length && !exactHit && recList.length + sysList.length === 1) pick(sysList[0]);
              else pick(typed);
            }
          }}
        />
        {query && <button type="button" className="font-search-clear" title="清空搜索" onClick={() => setQuery("")}><X size={12} /></button>}
      </div>

      <div className="font-list">
        {!q && <button type="button" className="font-item" aria-selected={!value} onClick={() => pick("")}>
          <span className="font-item-name muted">跟随默认{fallback ? `（${fallback}）` : ""}</span>
          {!value && <Check size={13} className="font-check" />}
        </button>}

        {q && !exactHit && <button type="button" className="font-item font-item-custom" onClick={() => pick(query.trim())}>
          <span className="font-item-name">使用自定义字体「{query.trim()}」</span>
        </button>}

        {!!recList.length && <>
          <div className="font-group-title">{kind === "zh" ? "常用中文字体" : "常用推荐"}</div>
          {recList.map(f => <button key={f} type="button" className="font-item" aria-selected={value === f} onClick={() => pick(f)}>
            <span className="font-item-name" style={{ fontFamily: f }}>{f}</span>
            <span className="font-item-sample" style={{ fontFamily: f }}>{sampleGlyph}</span>
            {value === f && <Check size={13} className="font-check" />}
          </button>)}
        </>}

        {!!sysList.length && <>
          <div className="font-group-title">本机已安装 · {sysList.length}</div>
          {sysList.map(f => <button key={f} type="button" className="font-item" aria-selected={value === f} onClick={() => pick(f)}>
            <span className="font-item-name" style={{ fontFamily: f }}>{f}</span>
            <span className="font-item-sample" style={{ fontFamily: f }}>{sampleGlyph}</span>
            {value === f && <Check size={13} className="font-check" />}
          </button>)}
        </>}

        {!recList.length && !sysList.length && !q && <div className="font-empty">正在读取本机字体…</div>}
      </div>
    </div>}

    {showSample && <div className="font-mini-preview" style={displayFont ? { fontFamily: displayFont } : undefined}>
      监控读数　CPU 46%　1.25 GHz
    </div>}
  </div>;
}

/** 中英文双字体组合控件：英文/数字与中文可分别指定不同本机字体，带合体实时预览。 */
export function DualFontPicker({
  font, fontZh, fallbackFont, fallbackFontZh, onFont, onFontZh, showSample = true,
}: {
  font?: string;
  fontZh?: string;
  fallbackFont?: string;
  fallbackFontZh?: string;
  onFont: (v: string) => void;
  onFontZh: (v: string) => void;
  showSample?: boolean;
}) {
  const stack = previewFontStack(font || fallbackFont, fontZh || fallbackFontZh);
  return <div className="instrument-controls">
    <FontPicker label="英文 / 数字字体" kind="latin" value={font} fallback={fallbackFont} set={onFont} showSample={false} />
    <FontPicker label="中文字体（独立）" kind="zh" value={fontZh} fallback={fallbackFontZh} set={onFontZh} showSample={false} />
    {showSample && <div className="font-mini-preview" style={stack ? { fontFamily: stack } : undefined}>
      处理器温度　CPU 46%　1.25 GHz
    </div>}
  </div>;
}

const INTERVAL_PRESETS = [
  { ms: 250, label: "250 ms · 极速" },
  { ms: 500, label: "500 ms · 流畅" },
  { ms: 1000, label: "1000 ms · 标准 (1 秒)" },
  { ms: 2000, label: "2000 ms · 省电 (2 秒)" },
  { ms: 3000, label: "3000 ms · 慢速 (3 秒)" },
  { ms: 5000, label: "5000 ms · 超低功耗 (5 秒)" },
];

export function DesignControls({canvas:c,onChange}:{canvas:Canvas;onChange:()=>void}) {
  type Design=Pick<Canvas,"font"|"fontZh"|"motion"|"fps"|"interval"|"theme"|"radius">;
  type Saved={name:string;design:Design};
  const [saved,setSaved]=useState<Saved[]>(()=>{
    try {
      const items=JSON.parse(localStorage.getItem("studio.designs")||"[]");
      return Array.isArray(items)?items.filter(s=>s && typeof s.name==="string" && s.design):[];
    } catch {return [];}
  });
  const [name,setName]=useState("");
  const [editing,edit]=useState(false);
  const intervalMs = c.interval ?? 1000;
  const [customIv, setCustomIv] = useState(String(intervalMs));
  useEffect(() => { setCustomIv(String(c.interval ?? 1000)); }, [c.interval]);
  const isPresetIv = INTERVAL_PRESETS.some(p => p.ms === intervalMs);
  const persist=(list:Saved[])=>{localStorage.setItem("studio.designs",JSON.stringify(list));setSaved(list);};
  const save=()=>{
    const title=name.trim();
    if(!title)return;
    if(saved.some(s=>s.name===title) && !confirm("覆盖同名样式「"+title+"」？"))return;
    const {font,fontZh,motion,fps,interval,theme,radius}=c;
    persist([{name:title,design:structuredClone({font,fontZh,motion,fps,interval,theme,radius})},...saved.filter(s=>s.name!==title)]);
    setName("");edit(false);
  };
  const setIntervalMs = (ms: number) => {
    const clamped = Math.max(200, Math.min(10000, Math.round(ms)));
    if (clamped === 1000) delete c.interval;
    else c.interval = clamped;
    onChange();
  };
  const fontSummary = [c.font, c.fontZh ? `中:${c.fontZh}` : ""].filter(Boolean).join(" + ") || "默认";
  const fontCount = (c.font ? 1 : 0) + (c.fontZh ? 1 : 0);
  const fpsText = (c.fps ?? 25) === 0 ? "静态" : `${c.fps ?? 25} FPS`;
  return <>
    <StudioSection
      icon={<Type size={13}/>}
      title="全局字体"
      summary={fontSummary}
      badgeCount={fontCount}
      defaultOpen={false}
      onReset={() => { delete c.font; delete c.fontZh; onChange(); }}
    >
      <DualFontPicker
        font={c.font}
        fontZh={c.fontZh}
        onFont={v => { if (v) c.font = v; else delete c.font; onChange(); }}
        onFontZh={v => { if (v) c.fontZh = v; else delete c.fontZh; onChange(); }}
      />
    </StudioSection>

    <StudioSection
      icon={<Gauge size={13}/>}
      title="动效、圆角与采样"
      summary={`${fpsText} · ${intervalMs}ms`}
      defaultOpen={false}
    >
      <div className="instrument-controls">
        <header>
          <span>样式方案</span>
          <button className="studio-btn subtle" onClick={()=>edit(!editing)}>保存样式</button>
        </header>
        {editing && <div className="studio-line">
          <input value={name} maxLength={32} aria-label="样式名称" placeholder="保存到本机浏览器" onChange={e=>setName(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing)save();}}/>
          <button className="studio-btn subtle" disabled={!name.trim()} onClick={save}>保存</button>
        </div>}
        {!!saved.length && <details><summary>我的样式 · {saved.length}</summary>
          {saved.map(({name,design})=><div className="studio-line" key={name}>
            <button className="studio-btn flex-1 min-w-0" title="应用配色、字体、圆角及动画设置" onClick={()=>{
              const {font,fontZh,motion,fps,interval,theme,radius}=structuredClone(design);
              Object.assign(c,{font,fontZh,motion,fps,interval,theme,radius});onChange();
            }}><span className="truncate">{name}</span></button>
            <button className="studio-btn" title="删除样式" onClick={()=>{
              if(confirm("删除样式「"+name+"」？"))persist(saved.filter(s=>s.name!==name));
            }}><Trash2/></button>
          </div>)}
        </details>}
        <label>背景圆角 · {c.radius??12}px<input aria-label="全局圆角" type="range" min={0} max={100} value={c.radius??12}
          onChange={e=>{c.radius=+e.target.value;onChange();}}/></label>
        <label>过渡 · {c.motion??400}ms<input aria-label="过渡时间" type="range" step={50} min={0} max={2000} value={c.motion??400}
          onChange={e=>{c.motion=+e.target.value;onChange();}}/></label>
        <label>动画帧率<select aria-label="动画帧率" value={c.fps??25} onChange={e=>{c.fps=+e.target.value;onChange();}}>
          <option value={0}>低功耗 · 静态</option>
          {[15,25,30,60].map(f=><option value={f} key={f}>{f} FPS</option>)}
        </select></label>
        <label>硬件采样间隔
          <select aria-label="采样间隔预设" value={isPresetIv ? String(intervalMs) : "custom"} onChange={e => {
            if (e.target.value !== "custom") setIntervalMs(+e.target.value);
          }}>
            {INTERVAL_PRESETS.map(p => <option key={p.ms} value={String(p.ms)}>{p.label}</option>)}
            {!isPresetIv && <option value="custom">自定义 · {intervalMs} ms</option>}
          </select>
        </label>
        <div className="studio-line">
          <input
            type="number"
            aria-label="自定义采样间隔毫秒"
            min={200}
            max={10000}
            step={50}
            value={customIv}
            onChange={e => {
              setCustomIv(e.target.value);
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n) && n >= 200 && n <= 10000) setIntervalMs(n);
            }}
            onBlur={() => setCustomIv(String(c.interval ?? 1000))}
          />
          <span className="text-xs text-color-desc">ms（200~10000）</span>
        </div>
        <p>硬件采样间隔每 {intervalMs} ms 更新一次（发布后后端采集与 OBS 叠加层同步生效）。部件单独指定的样式优先。</p>
      </div>
    </StudioSection>
  </>;
}

let copied:Pick<Widget,"style"|"fontFamily"|"fontZh"|"typography">|undefined;
export function StyleActions({w,schema,onChange}:Edit & {schema:StyleField[]}) {
  const [ready,setReady]=useState(!!copied);
  return <div className="studio-line">
    <button className="studio-btn subtle" onClick={()=>{copied=structuredClone({style:w.style,fontFamily:w.fontFamily,fontZh:w.fontZh,typography:w.typography});setReady(true);}}><Copy/>复制样式</button>
    <button className="studio-btn subtle" disabled={!ready} onClick={()=>{
      if(!copied)return;
      const valid=new Set(schema.map(f=>f.key.split(".")[0]));
      const style=structuredClone(copied.style || {});
      w.style=Object.fromEntries(Object.entries(style).filter(([k])=>valid.has(k)));
      if(copied.typography) w.typography=structuredClone(copied.typography); else delete w.typography;
      if(copied.fontFamily) w.fontFamily=copied.fontFamily; else delete w.fontFamily;
      if(copied.fontZh) w.fontZh=copied.fontZh; else delete w.fontZh;
      onChange();
    }}><ClipboardPaste/>粘贴样式</button>
  </div>;
}

export function ChannelEditor({w,metrics,onChange}:DataEdit) {
  if(w.type!=="rings" && w.type!=="radar")return null;
  const radar=w.type==="radar";
  const rows=w.metrics;
  return <StudioSection
    icon={<Layers size={13}/>}
    title="数据通道"
    badgeCount={rows.length}
    defaultOpen={true}
  >
    <div className="instrument-controls">
      <p>按顺序排列。量程填 0 时自动适配，单位与显示读数一致。</p>
      {rows.map((item,i)=><div key={i} className="control-card">
        <header>通道 {i+1}
          <ColorInput value={item.color||""} onChange={v=>{if(v)item.color=v;else delete item.color;onChange();}}/>
          <button disabled={!i} title="上移通道" onClick={()=>{rows.splice(i-1,0,...rows.splice(i,1));onChange();}}><ArrowUp size={14}/></button>
          <button title="删除通道" disabled={rows.length<=(radar?3:2)} onClick={()=>{rows.splice(i,1);onChange();}}><Trash2 size={14}/></button>
        </header>
        <MetricSelect metrics={metrics} value={item.metric} allowEmpty={false} compact onChange={v=>{if(v){item.metric=v;onChange();}}}/>
        <div className="studio-line">
          <input aria-label="通道简称" placeholder="简称" value={item.label||""} onChange={e=>{item.label=e.target.value;onChange();}}/>
          <input aria-label="通道下限" title="量程下限（留空默认 0）" placeholder="下限" type="number" min={-1000} max={1000000} value={item.min??""}
            onChange={e=>{if(e.target.value!=="")item.min=Math.round(+e.target.value);else delete item.min;onChange();}}/>
          <input aria-label="通道上限" title="量程上限（0 自动）" placeholder="上限" type="number" min={0} max={1000000} value={item.ceiling??""}
            onChange={e=>{if(e.target.value!=="")item.ceiling=Math.round(+e.target.value);else delete item.ceiling;onChange();}}/>
        </div>
      </div>)}
      <button className="studio-btn subtle" disabled={rows.length>=(radar?8:6)} onClick={()=>{
        const metric=metrics.find(m=>m.out&&!rows.some(r=>r.metric===m.out))?.out||rows[0].metric;
        rows.push({metric});onChange();
      }}><Plus/>添加通道</button>
    </div>
  </StudioSection>;
}

const effects={tint:"变色",pulse:"呼吸",glow:"发光",warn:"警告标记",hide:"隐藏",show:"仅满足时显示"};
export function RulesEditor({w,metrics,onChange}:DataEdit) {
  const rules=w.rules||[];
  const path=("metric" in w?w.metric:undefined)||metrics.find(m=>m.out)?.out;
  return <section className="ins-section instrument-controls">
    <h3>条件动画</h3>
    <p>按显示单位比较。多条命中时，最后一条优先。用顶部模拟按钮测试。</p>
    {rules.map((r,i)=><div className="control-card" key={i}>
      <header>规则 {i+1}
        <button disabled={!i} title="上移规则" onClick={()=>{rules.splice(i-1,0,...rules.splice(i,1));onChange();}}><ArrowUp size={14}/></button>
        <button disabled={i===rules.length-1} title="下移规则" onClick={()=>{rules.splice(i+1,0,...rules.splice(i,1));onChange();}}><ArrowDown size={14}/></button>
        <button title="删除规则" onClick={()=>{rules.splice(i,1);if(!rules.length)delete w.rules;onChange();}}><Trash2 size={14}/></button>
      </header>
      <MetricSelect metrics={metrics} value={r.metric} allowEmpty={false} compact onChange={v=>{if(v){r.metric=v;onChange();}}}/>
      <div className="studio-line">
        <select aria-label="比较条件" value={r.op} onChange={e=>{r.op=e.target.value as Trigger["op"];onChange();}}>
          {[">=",">","=","!=","<","<=","missing"].map(o=><option value={o} key={o}>{o==="missing"?"无数据":o}</option>)}
        </select>
        {r.op!=="missing" && <><input aria-label="条件阈值" type="number" step="any" value={r.value}
          onChange={e=>{r.value=+e.target.value;onChange();}}/>{metrics.find(m=>m.out===r.metric)?.unit}</>}
      </div>
      <div className="studio-line">
        <select aria-label="触发效果" value={r.effect} onChange={e=>{r.effect=e.target.value as Trigger["effect"];onChange();}}>
          {Object.entries(effects).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select>
        {r.effect!=="hide" && r.effect!=="show" && <ColorInput value={r.color||""} onChange={v=>{if(v)r.color=v;else delete r.color;onChange();}}/>}
      </div>
    </div>)}
    <button className="studio-btn subtle" disabled={!path||rules.length>=16} onClick={()=>{
      if(path){w.rules=[...rules,{metric:path,op:">=",value:80,effect:"pulse",color:"#ff715e"}];onChange();}
    }}><Plus/>添加规则</button>
  </section>;
}
