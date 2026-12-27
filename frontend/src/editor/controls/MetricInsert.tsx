import { Braces, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { Metric } from "../../types";
import "./metricInsert.css";

type Mode = "text" | "get" | "history";
type Target = { start:number; end:number; kind:"markup" | "script" | "path"; prefix?:string };
type Field = HTMLInputElement | HTMLTextAreaElement;

// Keep the original selection while the user moves focus to the search panel.
function targetFor(field:Field, html:boolean):Target {
  const {value,selectionStart,selectionEnd} = field;
  const start = selectionStart ?? value.length, end = selectionEnd ?? start;
  const before = value.slice(0,start);
  if (html && /<script\b[^>]*>(?:(?!<\/script\s*>)[\s\S])*$/i.test(before)) {
    const arg = before.match(/\bHWOB\s*\.\s*(?:get|text|history)\s*\(\s*(['"])([\w.]*)$/);
    if (arg && /^[\w.]*$/.test(value.slice(start,end))) {
      const rest = value.slice(end).match(/^[\w.]*/)?.[0] ?? "";
      return {start:start-arg[2].length,end:end+rest.length,kind:"path"};
    }
    return {start,end,kind:"script"};
  }
  const partial = before.match(/\{([^{}\s<>]*)$/u);
  if (partial && !/[{}]/.test(value.slice(start,end))) {
    const rest = value.slice(end).match(/^[\w.]*\}/)?.[0] ?? "";
    return {start:start-partial[0].length,end:end+rest.length,kind:"markup",prefix:partial[1]};
  }
  return {start,end,kind:"markup"};
}

export function MetricInsert({label,html=false,value,metrics,onChange}:{
  label:string; html?:boolean; value:string; metrics:Metric[]; onChange:(value:string)=>void;
}) {
  const id = useId();
  const field = useRef<Field|null>(null);
  const list = useRef<HTMLDivElement>(null);
  const [target,setTarget] = useState<Target|null>(null);
  const [query,setQuery] = useState("");
  const [index,setIndex] = useState(0);
  const [mode,setMode] = useState<Mode>("text");
  const [inline,setInline] = useState(false);
  const expanded = !!target;
  useEffect(()=>{
    if (expanded) list.current?.parentElement?.scrollIntoView({block:"nearest"});
  },[expanded]);
  const choices = metrics.flatMap(m => m.out ? [{path:m.out,name:m.name,unit:m.unit}] : []);
  if (target?.kind==="markup") choices.push({name:"本地时间",path:"time",unit:""}, {name:"本地日期",path:"date",unit:""});
  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = choices.filter(item=>words.every(word=>
    (item.name+" "+item.path+" "+(item.unit || "")).toLowerCase().includes(word)));
  function open(next:Target,auto:boolean) {
    setTarget(next);setInline(auto);setQuery(auto ? next.prefix ?? "" : "");setIndex(0);
    if (!auto) setMode("text");
  }
  function insert(path:string) {
    if (!target || !field.current) return;
    const {start,end,kind} = target;
    const token = kind==="path" ? path : kind==="markup" ? "{"+path+"}" :
      "HWOB."+mode+"('"+path+"'"+(mode==="history" ? ", 60" : "")+")";
    const next = value.slice(0,start)+token+value.slice(end);
    setTarget(null);
    onChange(next);
    requestAnimationFrame(()=>{
      const box=field.current;
      if (!box) return;
      box.focus({preventScroll:true});
      box.setSelectionRange(start+token.length,start+token.length);
    });
  }
  function keys(e:KeyboardEvent<Field>) {
    if (e.nativeEvent.isComposing || !target) return;
    if (e.key==="Escape") {
      e.preventDefault(); setTarget(null); field.current?.focus(); return;
    }
    if (e.key==="Enter" && matches[index]) {
      e.preventDefault(); insert(matches[index].path);return;
    }
    if (matches.length && (e.key==="ArrowDown" || e.key==="ArrowUp")) {
      e.preventDefault();
      const next=(index+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length;
      setIndex(next);
      list.current?.children[next]?.scrollIntoView({block:"nearest"});
    }
  }
  const props = {
    id,value,"aria-label":label,spellCheck:false,autoComplete:"off",className:"mi-source",
    ref:(node:Field|null)=>{field.current=node;},
    onChange:(e:React.ChangeEvent<Field>)=>{
      const next=targetFor(e.currentTarget,html);
      onChange(e.currentTarget.value);
      if (next.prefix!==undefined && (!html || !/<style\b[^>]*>[^<]*$/i.test(e.currentTarget.value.slice(0,next.start)))) open(next,true);
      else setTarget(null);
    },
    onClick:()=>setTarget(null),
    onKeyDown:(e:KeyboardEvent<Field>)=>{
      if (e.ctrlKey && e.code==="Space") {
        e.preventDefault(); open(targetFor(e.currentTarget,html),false);
      } else if (inline) {
        keys(e);
        if (["ArrowLeft","ArrowRight","Home","End"].includes(e.key)) setTarget(null);
      }
    },
  };
  return <div className="metric-insert" onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget as Node|null)) setTarget(null);
  }}>
    <div className="studio-line justify-between">
      <label htmlFor={id}>{label}</label>
      <button type="button" className="studio-btn mi-trigger" aria-expanded={!!target}
        onMouseDown={e=>e.preventDefault()}
        onClick={()=>target ? setTarget(null) : open(targetFor(field.current!,html),false)}>
        <Braces/>插入指标
      </button>
    </div>
    {html ? <textarea {...props} rows={8}/> : <input {...props} placeholder="输入文字或按 { 插入指标"/>}
    {target ? <div className="mi-panel">
      <div className="mi-search">
        <Search size={15}/>
        <input type="search" spellCheck={false} aria-label="搜索指标" autoFocus={!inline}
          placeholder="搜索名称或路径" value={query} onKeyDown={keys}
          onChange={e=>{setQuery(e.target.value);setIndex(0);setInline(false);if(list.current) list.current.scrollTop=0;}}/>
        <button type="button" aria-label="关闭指标列表" onClick={()=>{setTarget(null);field.current?.focus();}}><X size={15}/></button>
      </div>
      {target.kind==="script" && <div className="mi-modes">
        {(["text","get","history"] as const).map(m=><button key={m} type="button" className="studio-btn"
          aria-pressed={m===mode} onClick={()=>setMode(m)}>{({text:"带单位",get:"原始值",history:"历史"})[m]}</button>)}
      </div>}
      <div className="mi-list" ref={list}>
        {matches.map(({name,path,unit},i)=>
          <button key={path} type="button" data-current={index===i}
            onMouseDown={e=>e.preventDefault()} onClick={()=>insert(path)}>
            <span><b>{name}</b><code>{path}</code></span><small>{unit}</small>
          </button>)}
        {!matches.length && <p className="studio-hint">{choices.length?"没有匹配的指标":"请先注册指标"}</p>}
      </div>
      <div className="mi-footer">{target.kind==="path"?"替换脚本中的指标路径":target.kind==="script"?"插入 HWOB."+mode+"(…)":target.start===target.end?"在光标处插入":"替换选中内容"} · ↑ ↓ 选择 · Enter 确认</div>
    </div> : <div className="mi-help">输入 <kbd>{"{"}</kbd> 查找指标，选中已有内容可替换</div>}
  </div>;
}
