import { el, state, dig, meta, txt, sample, tail, percent, isHigh } from './core.js';
import { canvasFont, formatFor, splitUnit } from './typography.js';
import { scaleFor } from './spectrum.js';

export const TAU = 2 * Math.PI;
export const polar = (r, a) => [Math.sin(a)*r, -Math.cos(a)*r];

export function channel(ref, colors, i = 0, n = 60) {
  const mt = meta(ref);
  const values = tail(sample(ref.metric, n), n);
  const v = dig(state.HW, ref.metric);
  const range = scaleFor(ref, mt, values);
  const color = colors.trigger || (isHigh(v, mt.warn) ? colors.high : ref.color || colors.series[i]);
  const fraction = percent(v, range)/100;
  return {color, fraction, v, mt, range, values, value:txt(v, mt),
    name: ref.label || ref.metric.split('.')[0].toUpperCase()};
}

// One canvas per instrument. Only live motion/unfinished transitions request frames.
export function instrument(w, width, height, draw, continuous = false) {
  const host = el('canvas', 'instrument');
  const W = Math.max(1, Math.min(4096, width)), H = Math.max(1, Math.min(2048, height));
  const ratio = Math.min(2, 2048 / Math.max(W,H));
  host.width = Math.round(W*ratio); host.height = Math.round(H*ratio);
  host.style.width = W+'px'; host.style.height = H+'px';
  const g = host.getContext('2d');
  g.scale(host.width/W,host.height/H);
  document.body.appendChild(host);
  const D = Math.min(W,H);
  let font, colors, data, from, shown, start, last, phase = 0;
  function arc(r, a, b, width, color) {
    if (b <= a || r <= 0) return;
    g.beginPath(); g.arc(0,0,r,a-Math.PI/2,b-Math.PI/2);
    g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }
  function line(a,b,color,width=1) {
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle=color; g.lineWidth=width; g.stroke();
  }
  function label(str,x,y,size,color=colors.text,max=W,role='value',i=0,prefix='',scale=1) {
    if (!str || max <= 0) return;
    g.textBaseline='middle';
    if (!w.typography) {
      // HeroUI 现代排版：数值加粗、单位与前缀适当缩小并压低对比，标题轻度字距
      if (role==='value') {
        const [num, unit] = splitUnit(str);
        const runs = [];
        if (prefix) runs.push({ text: prefix, sz: size * .78, wt: 500, col: colors.dim, alpha: 1, dy: size * .03 });
        runs.push({ text: num, sz: size, wt: 700, col: color, alpha: 1, dy: 0 });
        if (unit) runs.push({ text: unit, sz: size * .64, wt: 500, col: color, alpha: .7, dy: size * .09 });
        const measured = runs.map(r => {
          g.font = r.wt + ' ' + r.sz + 'px ' + font;
          return { ...r, font: g.font, width: g.measureText(r.text).width };
        });
        const totalW = measured.reduce((a, b) => a + b.width, 0);
        g.save();
        g.translate(x, y);
        g.scale(Math.min(1, max / (totalW || 1)), 1);
        g.textAlign = 'left';
        let left = -totalW / 2;
        for (const r of measured) {
          g.font = r.font;
          g.globalAlpha = r.alpha;
          g.fillStyle = r.col;
          g.fillText(r.text, left, r.dy);
          left += r.width;
        }
        g.restore();
        return;
      }
      g.save();
      const wt = role === 'caption' || role === 'label' ? 600 : 500;
      g.font = wt + ' ' + size + 'px ' + font;
      if ((role === 'caption' || role === 'label') && size <= 15) g.letterSpacing = '0.06em';
      g.textAlign = 'center';
      g.fillStyle = role === 'caption' ? colors.dim : color;
      g.fillText(prefix + str, x, y, max);
      g.restore();
      return;
    }
    const fmt=formatFor(w,role,i);
    const [number,unit]=role==='value'?splitUnit(str):[str,''];
    const runs=[[number,fmt]];
    if (prefix) runs.unshift([prefix,formatFor(w,'label',i)]);
    if (unit) runs.push([unit,{...fmt,...formatFor(w,'unit',i)}]);
    const segments=runs.map(([text,f])=>{
      g.font=canvasFont(f,font,size,650,scale);
      g.letterSpacing=((f.spacing || 0)/scale)+'px';
      return {text,font:g.font,spacing:g.letterSpacing,color:f.color || color,width:g.measureText(text).width};
    });
    const width=segments.reduce((a,b)=>a+b.width,0);
    const sx = Math.min(1, max / (width || 1));
    const sy = sx < 0.85 ? sx / 0.85 : 1;
    g.save(); g.translate(x,y); g.scale(sx, sy);
    g.textAlign='left';
    let left=-width/2;
    for (const run of segments) {
      g.font=run.font; g.letterSpacing=run.spacing;
      g.fillStyle=run.color; g.fillText(run.text,left,0);
      left+=run.width;
    }
    g.restore();
  }
  function paint(now) {
    const t = state.motion ? Math.min(1, Math.max(0,(now-start)/state.motion)) : 1;
    shown = from + (data.fraction-from)*(1-(1-t)**3);
    const dt = Math.min(100,Math.max(0,now-last))/1000;
    last=now;
    phase += dt*(w.type==='fan' ? shown : 1);
    g.clearRect(0,0,W,H);
    g.save();
    try {
      draw({g,W,H,D,arc,line,label,colors,data,f:shown,phase,dt, t});
    } finally { g.restore(); }
    return (t<1 && from!==data.fraction && ['needle','liquid','fan'].includes(w.type)) || (continuous && w.speed!==0 &&
      (w.type==='ticker' || (w.type==='fan' ? shown>0 : shown>0 && shown<1)));
  }
  return {host, paint, update() {
    const css = getComputedStyle(host);
    const val = name => css.getPropertyValue('--'+name).trim();
    font = css.fontFamily;
    const accent=val('bar-fill'), second=w.style?.secondary || val('label-color');
    colors = {accent,second,bg:val('bg-color'),text:val('text-color'), high:val('bar-high'), dim:val('dim-color'),
      track:val('bar-bg'),trigger:val('trigger'),
      series:[accent,val('chip-label'),second,val('bar-high'),'#c678dd','#d19a66','#56b6c2','#abb2bf']};
    data = w.metric ? channel(w,colors,0,w.samples || 60) : {fraction:0};
    if (colors.trigger && w.type==='liquid') colors.text=val('original-text') || '#fff';
    from = state.fps && state.motion ? (shown ?? data.fraction) : data.fraction;
    start = performance.now(); last ??= start;
    return paint(start);
  }};
}
