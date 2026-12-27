import { useRef, useState, useSyncExternalStore } from "react";
import { Check, Palette, Pipette, RotateCcw, X } from "lucide-react";

const KEY = "hwobs.ui.accent";
const BLUE = "#3884ff";
const presets = [
  ["经典蓝", BLUE], ["紫罗兰", "#a28bff"], ["玫瑰粉", "#f475a6"],
  ["珊瑚红", "#ff6966"], ["琥珀橙", "#ffac50"], ["青柠绿", "#a3dc52"], ["薄荷青", "#62e3c1"],
];
const valid = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
const read = () => {
  try { return localStorage.getItem(KEY) || BLUE; } catch { return BLUE; }
};

function applyAccent(input: string) {
  const color = valid(input) ? input.toLowerCase() : BLUE;
  const [r,g,b] = [1,3,5].map(i => parseInt(color.slice(i,i+2),16) / 255);
  const max = Math.max(r,g,b), min = Math.min(r,g,b), d = max-min;
  const l = (max+min)/2;
  const s = d === 0 ? 0 : d / (1-Math.abs(2*l-1));
  const h = d === 0 ? 0 : max === r ? (g-b)/d : max === g ? (b-r)/d+2 : (r-g)/d+4;
  const linear = (n:number) => n <= .04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
  const lum = .2126*linear(r) + .7152*linear(g) + .0722*linear(b);
  const darkText = lum > .18;
  const root = document.documentElement.style;
  root.setProperty("--accent",color);
  root.setProperty("--brand-ink",lum > .35 ? "#101624" : "#fff");
  root.setProperty("--accent-hsl",[(h*60+360)%360, s*100+"%",l*100+"%"].join(" "));
  root.setProperty("--accent-on-hsl", darkText ? "220 45% 5%" : "0 0% 100%");
  // 深色面板上的小字和选框用较亮的同色调，按钮保留用户输入的原色。
  const mix = lum < .05 ? 61 : lum < .15 ? 47 : lum < .28 ? 29 : lum < .4 ? 14 : 0;
  root.setProperty("--accent-ink","color-mix(in srgb,"+color+", white "+mix+"%)");
  window.dispatchEvent(new Event("hwobs-accent"));
}
applyAccent(read());
window.addEventListener("storage", e => {
  if (e.key === KEY || e.key === null) applyAccent(read());
});
const subscribe = (fn:()=>void) => {
  window.addEventListener("hwobs-accent", fn);
  return () => window.removeEventListener("hwobs-accent", fn);
};
const getColor = () => document.documentElement.style.getPropertyValue("--accent") || BLUE;
export const useAccent = () => useSyncExternalStore(subscribe,getColor);

export function AccentPicker({compact=false}: {compact?:boolean}) {
  const color = useAccent();
  const dialog = useRef<HTMLDialogElement>(null);
  const [hex,setHex] = useState(color);
  const [failed,setFailed] = useState(false);
  const update = (v:string) => {
    const next = v.startsWith("#") ? v : "#"+v;
    setHex(next);
    if (!valid(next)) return;
    applyAccent(next);
    try {
      if (next.toLowerCase() === BLUE) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY,next.toLowerCase());
      setFailed(false);
    } catch { setFailed(true); }
  };
  return <>
    <button className={compact ? "studio-btn accent-trigger" : "nav-link accent-trigger"} title="界面强调色"
      aria-label="界面强调色" onClick={()=>{ setHex(color); dialog.current?.showModal(); }}>
      <Palette size={18}/>{!compact && <><span>界面强调色</span><i/></>}
    </button>
    <dialog className="accent-dialog" ref={dialog} aria-label="界面强调色设置" onMouseDown={e=>{
      if(e.target===dialog.current) dialog.current.close();
    }}>
      <div>
        <div className="accent-heading"><Palette size={19}/>界面强调色
          <button title="关闭" onClick={()=>dialog.current?.close()}><X size={17}/></button>
        </div>
        <p>应用到管理页和编辑器，不改变 OBS 输出。</p>
        <div className="accent-swatches">
          {presets.map(([name,c])=><button key={c} title={name} aria-label={name} aria-pressed={c===color}
            style={{background:c}} onClick={()=>update(c)}>{c===color && <Check size={17} strokeWidth={2.5}/>}</button>)}
        </div>
        <div className="accent-hex">
          <span title="打开取色器"><Pipette size={16}/><input aria-label="自定义强调色" type="color" value={color} onChange={e=>update(e.target.value)}/></span>
          <input type="text" value={hex} aria-label="强调色 HEX" maxLength={7} spellCheck={false}
            onFocus={e=>e.target.select()} onChange={e=>update(e.target.value.trim())}
            onBlur={()=>setHex(color)} onKeyDown={e=>{if(e.key==="Enter" && valid(hex)) dialog.current?.close();}}/>
          <small>{valid(hex)?"HEX":"请输入 6 位色值"}</small>
        </div>
        {failed && <p role="alert">当前浏览器无法保存，颜色仅在本页生效。</p>}
        <div className="accent-actions">
          <button className="reset-accent" onClick={()=>update(BLUE)}><RotateCcw size={14}/>恢复默认蓝色</button>
          <button className="button primary" onClick={()=>dialog.current?.close()}>完成</button>
        </div>
      </div>
    </dialog>
  </>;
}
