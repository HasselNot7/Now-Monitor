import { Modal, ModalBody, ModalContent, ModalHeader } from "@heroui/modal";
import { ArrowDownToLine, BookmarkPlus, Check, FileUp, LayoutTemplate, Maximize2, Minimize2, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { toast } from "../lib/toast";
import type { LayoutPreset, Metric, OverlayConfig, WidgetsMeta } from "../types";
import "./library.css";

export function thumbnailData(registered: Metric[], meta: WidgetsMeta | null) {
  const values: Record<string,number> = {
    "cpu.usage":36,"gpu.usage":68,"ram.pct":52,"net.up_mbps":8.24,"net.down_mbps":24.16,
    "cpu.fan_rpm":1370,"cpu.temp":54,"gpu.temp":63,"cpu.power_w":68,"gpu.power_w":185,"cpu.clock_mhz":4800,
    "gpu.clock_mhz":1950,"gpu.mem_pct":48,"ram.used":16.6,"ram.total":32,
  };
  const metrics = registered.slice();
  const example: Record<string, unknown> = Object.create(null);
  const history: Record<string,number[]> = {};
  for (const [i,[path,v]] of Object.entries(values).entries()) {
    const [group,key] = path.split(".");
    const bucket = (example[group] ??= {}) as Record<string, number>;
    bucket[key] = v;
    if (!registered.some(m=>m.out===path)) {
      const unit = path.endsWith("rpm") ? "RPM" : path.endsWith("temp") ? "°C" : group==="net" ? "Mbps" :
        path.endsWith("_w") ? "W" : path.endsWith("mhz") ? "MHz" : ["used","total"].includes(key) ? "GB" : "%";
      metrics.push({id:path,name:path,out:path,unit,digits:group==="net"?2:0});
    }
    history[path] = Array.from({length:300},(_,k)=> k===299 ? v :
      v * (0.88 + .18*Math.sin(k*.76+i) + .12*Math.cos(k*2.27+i) + .13*Math.sin(k*.32-i)));
  }
  example.logical_cpu = Array.from({length:24},(_,i)=>Math.round(12+80*Math.pow(Math.cos(i*.86),4)));
  example.disk = [
    { name: "Samsung 990 PRO 2TB", read: 412.6, write: 128.4, temp: 44 },
    { name: "WD_BLACK SN850X 2TB", read: 68.2, write: 14.5, temp: 49 },
  ];
  return {type:"hwobs-thumbnail", metrics, example, history, themes:meta?.themes ?? {}};
}

export function PresetThumb({cfg, data, animate=false}: {animate?:boolean;cfg:OverlayConfig; data:ReturnType<typeof thumbnailData>}) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [visible,setVisible] = useState(false);
  const {w,h} = cfg.canvas;
  const payloadRef = useRef({data, animate, cfg});
  payloadRef.current = {data, animate, cfg};
  const send = () => {
    const p = payloadRef.current;
    frame.current?.contentWindow?.postMessage({...p.data, animate: p.animate, layout: p.cfg}, location.origin);
  };
  useEffect(send,[cfg,data,visible,animate]);
  useEffect(()=>{
    if (!visible) return;
    const onMsg = (e: MessageEvent) => {
      if (e.source === frame.current?.contentWindow && e.data?.type === "hwobs-thumb-ready") {
        send();
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  },[visible]);
  useEffect(()=>{
    const box = ref.current!;
    const visibility = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting), {rootMargin:"80px"});
    const resize = new ResizeObserver(()=>{
      const s = Math.min((box.clientWidth - 14) / w, (box.clientHeight - 14) / h);
      box.style.setProperty("--thumb-scale", String(Math.max(0.05, s)));
    });
    visibility.observe(box); resize.observe(box);
    return ()=>{visibility.disconnect();resize.disconnect();};
  },[w,h]);
  const src = import.meta.env.DEV ? "/preview?preview=1&thumbnail=1" : "/?preview=1&thumbnail=1";
  return <div className="preset-thumb" ref={ref}>
    {visible && <iframe ref={frame} title="模板示意" aria-hidden="true" tabIndex={-1}
      src={src} onLoad={send} style={{width:w,height:h}}/>}
  </div>;
}

function usable(p:LayoutPreset) {
  const cfg=p?.config;
  return Number.isInteger(cfg?.canvas?.w) && cfg.canvas.w >= 50 &&
    Number.isInteger(cfg.canvas.h) && cfg.canvas.h >= 50 &&
    Array.isArray(cfg.widgets) && cfg.widgets.every(w=>w && typeof w.type==="string");
}

function downloadTemplate(entry: { name: string; desc: string; config: OverlayConfig }) {
  const safe = entry.name.replace(/[\\/:*?"<>|\s]+/g, "_") || "template";
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(entry, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safe}.hwobs-template.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** 模板库弹窗：内置 + 自存模板，支持载入 / 存为模板 / 导入 / 导出 / 删除。 */
export function TemplatePicker({ isOpen, onOpenChange, onPick, current, metrics, meta }: {
  isOpen: boolean;
  onOpenChange: (v: boolean) => void;
  onPick: (p: LayoutPreset) => Promise<boolean>;
  metrics: Metric[];
  meta: WidgetsMeta | null;
  current: OverlayConfig | null;
}) {
  const [list, setList] = useState<LayoutPreset[] | null>(null);
  const [form, setForm] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [enlarged, setEnlarged] = useState<LayoutPreset | null>(null);
  const [palette, setPalette] = useState("");
  const [scene,setScene]=useState("");
  const [shape,setShape]=useState("");
  const [scope,setScope] = useState("all");
  const [failed,setFailed] = useState(false);
  const request = useRef(0);
  const load = async () => {
    const token = ++request.current;
    setFailed(false);
    try {
      const data = await api.layoutPresets();
      if (request.current === token) setList(data.presets);
    } catch { if (request.current === token) setFailed(true); }
  };
  useEffect(() => {
    if (isOpen) {
      setScene(""); setShape("");setForm(false); setName(""); setDesc(""); setQuery(""); setScope("all"); setPalette(""); setEnlarged(null);
      setList(null); void load();
    }
    return () => { ++request.current; };
  }, [isOpen]);

  const pick = async (p:LayoutPreset) => {
    if (busy) return;
    if (p.config.widgets.some(w=>w.type==="html") &&
        !confirm("模板包含自定义 HTML，应用后可能执行脚本。仅在确认来源可信时继续。")) return;
    setBusy(true);
    try { if (await onPick(p)) onOpenChange(false); }
    finally { setBusy(false); }
  };

  const save = async () => {
    if (!current) return;
    setBusy(true);
    try {
      const rep = await api.saveLayoutPreset({
        name: name.trim() || "我的版式", desc: desc.trim(), config: current,
      });
      if (!rep.saved) {
        toast.danger("存为模板失败", { description: (rep.errors || []).join("；"), timeout: 6000 });
        return;
      }
      toast.success(`已存入模板库：${rep.entry!.name}`, { timeout: 2000 });
      setForm(false); setName(""); setDesc("");
      setQuery(""); setScope("user"); setShape(""); setScene(""); setEnlarged(null); setPalette(""); await load();
    } catch { toast.danger("无法保存模板，请检查连接"); }
    finally {
      setBusy(false);
    }
  };

  const exportCurrent = () => {
    if (!current) return;
    downloadTemplate({ name: name.trim() || current.name || "我的版式", desc: desc.trim(), config: current });
  };

  const importFile = async (f: File) => {
    setBusy(true);
    try {
      if (f.size > 1024 * 1024) { toast.danger("模板文件超过 1 MiB"); return; }
      const data = JSON.parse((await f.text()).replace(/^\uFEFF/, ""));
      const cfg = data && typeof data === "object" && data.config ? data.config : data;
      const pname = String(data?.name || f.name.replace(/\.json$/i, "")).slice(0, 40);
      const rep = await api.saveLayoutPreset({ name: pname, desc: String(data?.desc || "导入的模板"), config: cfg });
      if (!rep.saved) {
        toast.danger("导入失败", { description: (rep.errors || []).join("；"), timeout: 6000 });
      } else {
        toast.success(`已导入模板：${pname}`, { timeout: 2000 });
        setQuery(""); setScope("user"); setShape(""); setScene(""); setEnlarged(null); setPalette(""); await load();
      }
    } catch (e) {
      toast.danger("导入失败", { description: e instanceof SyntaxError ? "文件不是合法 JSON" : "请检查连接后重试", timeout: 6000 });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (p: LayoutPreset) => {
    if (!confirm("删除模板「" + p.name + "」？")) return;
    const rep = await api.removeLayoutPreset(p.id).catch(() => ({removed:false, error:"无法连接服务"}));
    if (rep.removed) {
      setEnlarged(null);
      setList(l => (l || []).filter(x => x.source !== "user" || x.id !== p.id));
      toast.default(`已删除模板：${p.name}`);
    } else {
      toast.danger("删除失败", { description: rep.error, timeout: 6000 });
    }
  };


  const sample = useMemo(()=>thumbnailData(metrics,meta),[metrics,meta]);
  const filtered = (list ?? []).filter(p=>{
    if (enlarged) return p === enlarged;
    if (scope!=="all" && p.source!==scope) return false;
    const canvas = p.config?.canvas;
    if(scene && p.scene!==scene) return false;
    if(shape==="transparent" && !canvas?.transparent) return false;
    if(shape && shape!=="transparent" && (!canvas || (canvas.w>=canvas.h*3?"bar":canvas.w<canvas.h?"tall":"panel")!==shape)) return false;
    return [p.name,p.desc,p.scene,p.series,canvas?.w,canvas?.h,...(Array.isArray(p.config?.widgets)?p.config.widgets.map(w=>meta?.widgets[w?.type]?.label):[])].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const mine = filtered.filter(p=>p.source==="user");
  const builtin = filtered.filter(p=>p.source!=="user");
  const section = (items:LayoutPreset[], heading:string) => items.length>0 && <section>
    <h3>{heading}<small>{items.length}</small></h3>
    <div className="preset-grid">
      {items.map(p=>{
        const valid = usable(p);
        const cfg = valid && palette
          ? {...p.config, canvas:{...p.config.canvas,theme:palette}}
          : p.config;
        return <article key={p.id}>
          <button type="button" className="preset-choose" disabled={busy || !valid} onClick={()=>void pick({...p,config:cfg})}>
            {valid ? <PresetThumb animate={!!enlarged} cfg={cfg} data={sample}/> : <div className="preset-thumb">版式文件损坏</div>}
            <div className="preset-info">
              {p.series && <div className="series-info">{p.series} <span>{p.scene}</span></div>}
              <div><strong title={p.name}>{p.name}</strong>{valid && <small>{cfg.canvas.w} × {cfg.canvas.h}</small>}</div>
              <p>{typeof p.desc==="string" && p.desc ? p.desc : "自定义模板"}</p>
              {valid && <footer>{cfg.widgets.length} 个部件
                {cfg.canvas.transparent && <span>透明背景</span>}
                {cfg.widgets.some(w=>w.type==="html") && <span>HTML</span>}
                <b>载入草稿 →</b>
              </footer>}
            </div>
          </button>
          {valid && <button type="button" className="preset-expand"
            title={enlarged ? "返回模板列表" : "放大预览"} onClick={()=>setEnlarged(enlarged ? null : p)}>
            {enlarged ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}
          </button>}
          {valid && <button type="button" className={p.source==="user" ? "preset-export shifted" : "preset-export"}
            title="导出此模板 JSON 分享" onClick={()=>downloadTemplate({ name: p.name, desc: p.desc || "", config: cfg })}>
            <ArrowDownToLine size={14}/>
          </button>}
          {p.source==="user" && <button title="删除这个模板" className="preset-delete"
            disabled={busy} onClick={()=>void remove(p)}><Trash2 size={15}/></button>}
        </article>;
      })}
    </div>
  </section>;

  return <Modal isOpen={isOpen} size="5xl" placement="center"
    onOpenChange={open=>{if(!busy)onOpenChange(open);}} isDismissable={!busy} isKeyboardDismissDisabled={busy}>
    <ModalContent className="preset-library">
      <ModalHeader><LayoutTemplate size={21}/>模板库</ModalHeader>
      <ModalBody>
        <div className="preset-tools">
          <label><Search size={15}/><input type="search" value={query} placeholder="搜索模板、部件或尺寸" onChange={e=>{setQuery(e.target.value);setEnlarged(null);}}/></label>
          <input type="file" ref={fileRef} hidden accept=".json,application/json"
            onChange={e=>{const f=e.target.files?.[0]; if(f) void importFile(f);}}/>
          <button disabled={busy} onClick={()=>fileRef.current?.click()}><FileUp/>导入文件</button>
          <button disabled={busy || !current} onClick={exportCurrent}><ArrowDownToLine/>导出当前版式</button>
          <button disabled={busy || !current} className="accent-action" onClick={()=>setForm(v=>!v)}><BookmarkPlus/>存为模板</button>
        </div>
        {form && <form className="preset-form" onSubmit={e=>{e.preventDefault();if(!busy)void save();}}>
          <input aria-label="模板名" autoFocus maxLength={40} placeholder="模板名称" value={name} onChange={e=>setName(e.target.value)}/>
          <input aria-label="模板简介" maxLength={120} placeholder="一句话简介（选填）" value={desc} onChange={e=>setDesc(e.target.value)}/>
          <button className="accent-action" disabled={busy} type="submit"><Check/>保存</button>
        </form>}
        <div className="preset-tabs">
          {[["all","全部"],["builtin","内置"],["user","我的"]].map(([id,title])=>
            <button key={id} aria-pressed={scope===id} onClick={()=>{setScope(id);setEnlarged(null);setScene("");setShape("");}}>{title}</button>)}
          <select aria-label="直播场景" value={scene} onChange={e=>{setScene(e.target.value);setEnlarged(null);}}>
            <option value="">全部场景</option>
            {[...new Set(list?.filter(p=>scope==="all"||p.source===scope).map(p=>p.scene).filter(Boolean))].map(v=><option key={v}>{v}</option>)}
          </select>
          <select aria-label="版式形状" value={shape} onChange={e=>{setShape(e.target.value);setEnlarged(null);}}>
            <option value="">全部版式</option><option value="bar">横幅 / 底栏</option>
            <option value="tall">竖屏 / 侧栏</option><option value="panel">面板</option>
            <option value="transparent">透明叠加</option>
          </select>
          <select aria-label="试用画布主题" title="载入草稿时应用主题，保留部件单独指定的颜色"
            value={palette} onChange={e=>setPalette(e.target.value)}>
            <option value="">原版配色</option>
            {Object.entries(meta?.themes ?? {}).map(([id,t])=><option key={id} value={id}>{t.label}</option>)}
          </select>
          <span>示例数据 · 点击载入草稿，可撤销</span>
        </div>
        <div className={enlarged ? "preset-scroll enlarged" : "preset-scroll"} key={scope+query+scene+shape+enlarged?.id}>
          {failed ? <button className="studio-btn" onClick={()=>void load()}>读取模板失败，点击重试</button>
            : !list ? <p>正在加载模板…</p> : !filtered.length ? <p>{query?"没有匹配的模板":"暂无模板"}</p>
            : <>{section(mine,"我的模板")}{section(builtin,"内置模板")}</>}
        </div>
      </ModalBody>
    </ModalContent>
  </Modal>;
}
