import { instrument } from '../instruments.js';

const segments = ['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abcdfg'];
const lines = [[1,0,9,0],[10,1,10,9],[10,11,10,19],[9,20,1,20],[0,19,0,11],[0,9,0,1],[1,10,9,10]];

export function makeSeven(w) {
  return instrument(w,w.w ?? 206,w.h ?? 78,({g,W,H,data,colors,label})=>{
    const decimals=w.decimals ?? 0, digits=w.digits ?? 3;
    const unit=data.mt.unit || '';
    const str=Number.isFinite(data.v)?(data.v/data.mt.divide).toFixed(decimals):'-'.repeat(digits);
    const chars=str.padStart(digits+(decimals?decimals+1:0),' ');
    if (w.typography?.value) {
      label(str,unit ? W*.39 : W/2,H/2,H*.72,data.color,unit ? W*.76 : W*.96);
      if (unit) label(unit,W*.89,H*.76,H*.23,colors.second,W*.2,'unit');
      return;
    }
    const total=chars.replace('.','').length*15+(chars.includes('.')?4:0)+(unit?Math.min(30,unit.length*5+4):0);
    const scale=Math.min(W/total,H/24);
    g.translate((W-total*scale)/2,H/2-10*scale); g.scale(scale,scale); g.translate(2,0);
    for(const ch of chars){
      if(ch==='.'){g.fillStyle=data.color; g.fillRect(-2,18,2.4,2.4); g.translate(4,0); continue;}
      const on=ch==='-'?'g':segments[ch] || '';
      lines.forEach(([x,y,u,v],i)=>{
        const lit=on.includes('abcdefg'[i]);
        g.strokeStyle=lit?data.color:colors.track; g.lineWidth=1.88;
        g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
      });
      g.translate(15,0);
    }
    label(unit,(total-15*chars.replace('.','').length-4)/2,16,7,colors.second,Math.min(27,unit.length*5+1),'unit',0,'',scale);
  });
}
