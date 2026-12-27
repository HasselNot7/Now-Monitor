import { Modal, ModalBody, ModalContent, ModalHeader } from "@heroui/modal";
import { ArrowDownToLine, BookmarkPlus, Check, FileUp, LayoutTemplate, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { toast } from "../lib/toast";
import type { LayoutPreset, Metric, OverlayConfig, WidgetsMeta } from "../types";
import "./library.css";

function thumbnailData(registered: Metric[], meta: WidgetsMeta | null) {
  const values: Record<string,number> = {
    "cpu.usage":36,"gpu.usage":68,"ram.pct":52,"net.up_mbps":8.24,"net.down_mbps":24.16,
    "cpu.temp":54,"gpu.temp":63,"cpu.power_w":68,"gpu.power_w":185,"cpu.clock_mhz":4800,
    "gpu.clock_mhz":1950,"gpu.mem_pct":48,"ram.used":16.6,"ram.total":32,
  };
  const metrics = registered.slice();
  const example: Record<string,Record<string,number>> = Object.create(null);
  const history: Record<string,number[]> = {};
  for (const [i,[path,v]] of Object.entries(values).entries()) {
    const [group,key] = path.split(".");
    (example[group] ??= {})[key] = v;
    if (!registered.some(m=>m.out===path)) {
      const unit = path.endsWith("temp") ? "°C" : group==="net" ? "Mbps" :
        path.endsWith("_w") ? "W" : path.endsWith("mhz") ? "MHz" : ["used","total"].includes(key) ? "GB" : "%";
      metrics.push({id:path,name:path,out:path,unit,digits:group==="net"?2:0});
    }
    history[path] = Array.from({length:60},(_,k)=> k===59 ? v :
      v * (0.88 + .18*Math.sin(k*.76+i) + .12*Math.cos(k*2.27+i) + .13*Math.sin(k*.32-i)));
  }
  return {type:"hwobs-thumbnail", metrics, example, history, themes:meta?.themes ?? {}};
}

function PresetThumb({cfg, data}: {cfg:OverlayConfig; data:ReturnType<typeof thumbnailData>}) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [visible,setVisible] = useState(false);
  const {w,h} = cfg.canvas;
  const send = () => frame.current?.contentWindow?.postMessage({...data,layout:cfg},location.origin);
  useEffect(send,[cfg,data,visible]);
  useEffect(()=>{
    const box = ref.current!;
    const visibility = new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting), {rootMargin:"80px"});
    const resize = new ResizeObserver(()=>{
      box.style.setProperty("--thumb-scale",String(Math.min((box.clientWidth-24)/w, (box.clientHeight-20)/h)));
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
      setForm(false); setName(""); setDesc(""); setQuery(""); setScope("all");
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
      setQuery(""); setScope("user"); await load();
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
        setQuery(""); setScope("user"); await load();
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
      setList(l => (l || []).filter(x => x.source !== "user" || x.id !== p.id));
      toast.default(`已删除模板：${p.name}`);
    } else {
      toast.danger("删除失败", { description: rep.error, timeout: 6000 });
    }
  };


  const sample = useMemo(()=>thumbnailData(metrics,meta),[metrics,meta]);
  const filtered = (list ?? []).filter(p=>{
    if (scope!=="all" && p.source!==scope) return false;
    const canvas = p.config?.canvas;
    return [p.name,p.desc,canvas?.w,canvas?.h].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  const mine = filtered.filter(p=>p.source==="user");
  const builtin = filtered.filter(p=>p.source!=="user");
  const section = (items:LayoutPreset[], heading:string) => items.length>0 && <section>
    <h3>{heading}<small>{items.length}</small></h3>
    <div className="preset-grid">
      {items.map(p=>{
        const valid = usable(p);
        const cfg = p.config;
        return <article key={p.id}>
          <button type="button" className="preset-choose" disabled={busy || !valid} onClick={()=>void pick(p)}>
            {valid ? <PresetThumb cfg={cfg} data={sample}/> : <div className="preset-thumb">版式文件损坏</div>}
            <div className="preset-info">
              <div><strong title={p.name}>{p.name}</strong>{valid && <small>{cfg.canvas.w} × {cfg.canvas.h}</small>}</div>
              <p>{typeof p.desc==="string" && p.desc ? p.desc : "自定义模板"}</p>
              {valid && <footer>{cfg.widgets.length} 个部件
                {cfg.canvas.transparent && <span>透明背景</span>}
                {cfg.widgets.some(w=>w.type==="html") && <span>HTML</span>}
                <b>载入草稿 →</b>
              </footer>}
            </div>
          </button>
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
          <label><Search size={15}/><input type="search" value={query} placeholder="搜索模板或尺寸" onChange={e=>setQuery(e.target.value)}/></label>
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
            <button key={id} aria-pressed={scope===id} onClick={()=>setScope(id)}>{title}</button>)}
          <span>缩略图使用示例数据 · 点击载入草稿，可撤销</span>
        </div>
        <div className="preset-scroll" key={scope+query}>
          {failed ? <button className="studio-btn" onClick={()=>void load()}>读取模板失败，点击重试</button>
            : !list ? <p>正在加载模板…</p> : !filtered.length ? <p>{query?"没有匹配的模板":"暂无模板"}</p>
            : <>{section(mine,"我的模板")}{section(builtin,"内置模板")}</>}
        </div>
      </ModalBody>
    </ModalContent>
  </Modal>;
}
