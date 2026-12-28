import { fontStack, registerCjkFont, state } from './core.js';

// Repeated fields inherit their role until that position has its own override.
export function formatFor(w, role, i) {
  const map = w.typography;
  return {...map?.[role], ...map?.[role+i]};
}

const selectors = {
  prompt: {user:'.prompt-user',symbol:'.prompt-symbol',command:'.prompt-cmd'},
  stat: {label:'.stat-label', value:'.tv,.tmiss'},
  range: {label:'.range-cell > span', value:'strong'},
  trend: {label:'.trend-label', value:'strong'},
  gauge: {label:'.gauge-label', value:'.gauge-mid > span:first-child'},
  chips: {label:'.chip-k', value:'.chip-v'},
  value: {label:'.vn', value:'.vv', suffix:'.vs'},
  cards: {label:'.metric-label', value:'.metric-value', sub:'.metric-sub > span', bracket:'.mc-brk'},
  table: {label:'.tc-label', value:'.tc-value', header:'.th'},
  multispark: {label:'.ms-name', value:'.ms-val'},
  frame: {label:'b', index:'sup', tag:'span'},
  meter: {label:'b', value:'span'},
  light: {label:'.light-label'},
  disks: {label:'.disk-name', rate:'.disk-rate', temp:'.disk-temp'},
  timer: {label:'.tm-prefix', time:'.tm-val'},
  clock: {time:'time', date:'.clock-date'},
  alertbar: {body:'.ab-msg'},
  text: {body:'.literal', value:'.tv,.tmiss'},
  ticker: {body:'.literal', value:'.tv,.tmiss', separator:'b'},
  badge: {body:'.literal', value:'.tv,.tmiss'},
};

function styleText(node, fmt, baseLatin, baseZh) {
  const s=node.style;
  if (fmt.font || fmt.fontZh) {
    const stack=fontStack(fmt.font || baseLatin, fmt.fontZh || baseZh);
    s.setProperty('--console-font', stack);
    s.fontFamily=stack;
  }
  if (fmt.size) {
    s.fontSize=fmt.size+'px';
    s.lineHeight='1.28';
  }
  if (fmt.weight) s.fontWeight=String(fmt.weight);
  if (fmt.color) s.color=fmt.color;
  if (fmt.spacing!=null) s.letterSpacing=fmt.spacing+'px';
  if (fmt.italic!=null) s.fontStyle=fmt.italic?'italic':'normal';
}

// Keep the original separator (including the space before °C) intact.
export function splitUnit(str) {
  const m=/^([+\-−]?\d+(?:[.,]\d+)?)(\s*[^\d\s.,:/].*)$/u.exec(str);
  return m ? [m[1],m[2]] : [str,''];
}

export function typeset(host,w) {
  if (!w.typography || !selectors[w.type]) return;
  const baseLatin = w.fontFamily || state.canvasFont;
  const baseZh = w.fontZh || state.canvasFontZh;
  for (const [role,selector] of Object.entries(selectors[w.type])) {
    host.querySelectorAll(selector).forEach((node,index)=>{
      const i=Number(node.dataset.slot ?? index);
      styleText(node,formatFor(w,role,i),baseLatin,baseZh);
      if (role!=='value' || !(w.typography.unit || w.typography['unit'+i])) return;
      const [v,u]=splitUnit(node.textContent);
      if (!u) return;
      const unit=document.createElement('span');
      unit.textContent=u;
      styleText(unit,formatFor(w,'unit',i),baseLatin,baseZh);
      node.replaceChildren(v,unit);
    });
  }
}

export function canvasFont(fmt, font, size, weight, scale=1) {
  let fam = font;
  if (fmt.font || fmt.fontZh) {
    if (fmt.font) fam = fontStack(fmt.font, fmt.fontZh || state.canvasFontZh);
    else fam = JSON.stringify(registerCjkFont(fmt.fontZh)) + ', ' + font;
  }
  return (fmt.italic?'italic ':'')+(fmt.weight || weight)+' '+(fmt.size ? fmt.size/scale : size)+'px '+fam;
}
