import { dig, state, meta, el } from './core.js';

function matches(rule) {
  const raw=dig(state.HW,rule.metric);
  if(rule.op==='missing') return !Number.isFinite(raw);
  if(!Number.isFinite(raw)) return false;
  const v=raw/meta(rule).divide, t=rule.value;
  switch(rule.op) {
    case '>': return v>t;
    case '<': return v<t;
    case '>=': return v>=t;
    case '<=': return v<=t;
    case '=': return v===t;
    case '!=': return v!==t;
    default: return false;
  }
}

// Last matching rule wins. Explicitly hidden layers stay hidden.
export function conditional(host,w) {
  const rules=w.rules;
  if(!rules?.length || w.visible===false) return null;
  const keys=['--bar-fill','--bar-high','--text-color','--chip-label','--label-color','--trigger','color'];
  host.style.setProperty("--original-text", getComputedStyle(host).getPropertyValue("--text-color"));
  const saved=keys.map(k=>host.style.getPropertyValue(k));
  const marker=rules.some(r=>r.effect==='warn')?el('span','instrument-warning'):null;
  if(marker){
    marker.textContent='!';
    marker.setAttribute('aria-label','告警');
    document.body.appendChild(marker);
  }
  let previous;
  return ()=>{
    const rule=rules.slice().reverse().find(matches) || null;
    if(previous===rule) return false;
    previous=rule;
    const effect=rule?.effect;
    const hide=effect==='hide'||(!rule && rules.some(r=>r.effect==='show'));
    host.style.visibility=hide?'hidden':'';
    const color=rule?.color || 'var(--bar-high)';
    const tint=rule && effect!=='show' && !hide;
    const ink=rule?.color || getComputedStyle(document.body).getPropertyValue('--bar-high');
    keys.forEach((k,i)=>host.style.setProperty(k,tint?ink:saved[i]));
    host.toggleAttribute('data-alert',!!tint);
    host.classList.toggle('rule-pulse',effect==='pulse');
    host.classList.toggle('rule-glow',effect==='glow');
    if(marker){
      marker.hidden=effect!=='warn';
      marker.style.background=color;
      marker.style.left=Math.max(0,host.offsetLeft+host.offsetWidth-20)+'px';
      marker.style.top=host.offsetTop+'px';
    }
    return true;
  };
}
