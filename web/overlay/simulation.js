// Simulation lives only in the preview document. No writes or requests.
import { state, dig } from './core.js';

const levels = {idle: .085, game:.68, full:.985, hot:.91};
export function simulate(source, config, seq) {
  const result=structuredClone(source || {});
  result.ok=true;
  result.degraded=null;
  const level=levels[config.mode] ?? .5;
  let i=0;
  const jitter=(i)=>1+.1*Math.sin(seq*.7+i*2.1)+.035*Math.sin(seq*1.63+i*.4);
  for(const [path,m] of state.byOut){
    const keys=path.split('.');
    if(keys.some(k=>!k||['__proto__','constructor','prototype'].includes(k))) continue;
    const known=dig(source,path);
    const unit=m.unit || '';
    const multiplier=m.divide || 1;
    const cap=m.range?.[1] || (unit==='%'?100:Math.max(multiplier,Number(known)||100));
    let value=cap*level*jitter(i++);
    if (unit.includes('°') || path.includes('temp')) value=(config.mode==='hot'?98:30+level*48)*jitter(i)*multiplier;
    if (path==='cpu.fan_rpm') value=500+2200*level;
    if (path==='cpu.clock_mhz') value=1200+3900*level;
    if (path==='gpu.clock_mhz') value=300+2200*level;
    if (path==='ram.total') value=32;
    if (path==='ram.used') value=32*level;
    if (path==='gpu.mem_total_mb') value=12288;
    if (path==='gpu.mem_used_mb') value=12288*level;
    if (unit==='%') value=Math.min(100,value);
    if (config.mode==='game' && path==='gpu.usage') value=Math.min(100,91*jitter(1));
    if (config.mode==='hot' && path.endsWith('.temp')) value=98;
    if (Object.hasOwn(config.values,path)) value=config.values[path]===null ? null : config.values[path]*multiplier;
    let dst=result;
    for (const k of keys.slice(0,-1)) {
      if (!Object.hasOwn(dst,k) || !dst[k] || typeof dst[k]!=='object') dst[k]={};
      dst=dst[k];
    }
    dst[keys.at(-1)]=value;
  }
  result.logical_cpu=Array.from({length:source?.logical_cpu?.length||16},(_,k)=>Math.min(100,level*100*jitter(k)));
  result.disk=[{name:'NVMe 01',read:680*level,write:219*level,temp:30+32*level}];
  return result;
}
