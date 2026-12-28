import { typeset } from '../typography.js';
import { el, compileParts, partsToNodes } from '../core.js';

export function makeTicker(w) {
  const parts = compileParts(w.text ?? "NOW MONITOR    /    {time}");
  const reel = el('div');
  const host = el('div', 'instrument-ticker', [reel]);
  const fade = 'linear-gradient(to right, transparent 0%, #000 5%, #000 95%, transparent 100%)';
  host.style.cssText = 'display:flex;align-items:center;overflow:hidden;white-space:pre;line-height:1.3;font-variant-numeric:tabular-nums;font-weight:500;color:var(--dim-color);width:'
    + (w.w ?? 500) + 'px;min-height:' + (w.h ?? 46) + 'px;font-size:' + (w.size ?? 18)
    + 'px;mask-image:' + fade + ';-webkit-mask-image:' + fade;
  reel.style.display = 'flex';
  document.body.appendChild(host);
  let previousTime = performance.now(), width = 0, previous = '', offset = 0;
  function paint(now) {
    offset = (offset + Math.max(0, Math.min(100, now - previousTime)) / 1000 * (w.speed ?? 52)) % width;
    previousTime = now;
    reel.style.transform = 'translateX(-' + offset + 'px)';
    return true;
  }
  return {
    host, paint, update() {
      const item = el('span', '', [...partsToNodes(parts, !!w.typography), el('b')]);
      item.lastElementChild.textContent = '     •     ';
      item.lastElementChild.style.color = 'var(--subtext-color)';
      if (item.textContent !== previous || !width) {
        previous = item.textContent;
        reel.replaceChildren(item);
        typeset(item, w);
        width = Math.max(1, item.offsetWidth);
        const copies = Math.min(128, Math.ceil(host.clientWidth / width));
        for (let i = 0; i < copies; i++) reel.append(item.cloneNode(true));
      }
      return true;
    },
  };
}
