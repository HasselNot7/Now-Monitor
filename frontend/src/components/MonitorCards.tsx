import { useId, useState } from "react";
import { Cpu, MemoryStick, Network, Gpu } from "lucide-react";
import type { HW, Sample } from "../types";

const cards = [
  { key: "cpu", name: "CPU 使用率", Icon: Cpu, color: "#53e1bd", detail: (hw: HW) => hw.cpu?.temp == null ? "" : hw.cpu.temp + " °C" },
  { key: "gpu", name: "GPU 使用率", Icon: Gpu, color: "#a995ff", detail: (hw: HW) => hw.gpu?.temp == null ? "" : hw.gpu.temp + " °C" },
  { key: "ram", name: "内存占用", Icon: MemoryStick, color: "#67b6ff", detail: (hw: HW) => hw.ram?.used == null ? "" : hw.ram.used + " GB" },
  { key: "down", name: "网络下行", Icon: Network, color: "#f4ae68", detail: (hw: HW) => hw.net?.up_mbps == null ? "" : "↑ " + hw.net.up_mbps.toFixed(2) },
] as const;

type Series = (typeof cards)[number]["key"];

function Sparkline({ samples, series, active }: {samples: Sample[]; series: Series; active: number | null}) {
  const id = useId();
  const values = samples.map(s => s[series]).filter((v): v is number => v != null);
  if (!values.length) return <div className="waiting">暂无读数</div>;
  const low = Math.max(0, Math.min(...values) - (series === "down" ? 0 : 3));
  const span = Math.max(series === "down" ? 0.1 : 7, Math.max(...values) - low);
  const lines: string[][] = [];
  let segment: string[] = [];
  const dots = samples.map((s, i) => {
    const v = s[series];
    if (v == null) { segment = []; return null; }
    const x = 300 * (samples.length === 1 ? 1 : i / (samples.length - 1));
    const y = 48 - (v - low) / span * 42;
    if (!segment.length) lines.push(segment);
    segment.push(x.toFixed(2) + "," + y.toFixed(2));
    return {x, y};
  });
  const focus = dots[active ?? dots.length - 1];
  return <svg className="spark" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden>
    <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".28"/><stop offset="1" stopColor="currentColor" stopOpacity=".015"/>
    </linearGradient></defs>
    {lines.map((line, i) => <g key={i}>
      <polygon points={`${line[0].split(",")[0]},60 ${line.join(" ")} ${line[line.length-1].split(",")[0]},60`} fill={`url(#${id})`}/>
      <polyline points={line.join(" ")} stroke="currentColor" strokeWidth="1.8" vectorEffect="non-scaling-stroke"
        fill="none" strokeLinejoin="round"/>
    </g>)}
    {focus && active != null && <>
      <path d={`M${focus.x},0v60`} stroke="currentColor" opacity=".5" strokeDasharray="3 3"/>
      <circle cx={focus.x} cy={focus.y} r="3" fill="currentColor"/>
    </>}
  </svg>;
}

export function MonitorCards({hw, history}: {hw: HW | null; history: Sample[]}) {
  const [hover, setHover] = useState<number | null>(null);
  const index = hover == null ? null : Math.round(hover * (history.length - 1));
  const sample = history[index ?? history.length - 1];
  return <div className="readouts" onPointerLeave={() => setHover(null)}>
    {cards.map(({key, name, Icon, color, detail}) => {
      const value = sample?.[key];
      return <article key={key} className="surface readout" style={{"--tone": color} as React.CSSProperties}
        title={key === "down" ? "单位为 Mbps，AIDA64 速率需按本机标定" : "移动指针查看同一时间的读数"}
        onPointerMove={e => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
        }}>
        <div className="readout-title"><Icon size={18}/>{name}
          <small>{index != null && sample ? new Date(sample.ts * 1000).toLocaleTimeString("zh-CN", {hour12:false}) : hw && detail(hw)}</small>
        </div>
        <div className="reading">{value == null ? "—" : key === "down" ? value.toFixed(2) : +value.toFixed(1)}
          <span>{key === "down" ? "Mbps" : "%"}</span>
        </div>
        <Sparkline samples={history} series={key} active={index}/>
      </article>;
    })}
  </div>;
}
