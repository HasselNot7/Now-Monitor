import { el, text } from '../core.js';

export function makeFrame(w) {
  const head = el('div', 'terminal-head', [
    el('sup', '', [text(w.index || '')]), el('b', '', [text(w.title || '')]),
    el('i'), el('span', '', [text(w.tag || '')]),
  ]);
  const host = el('div', 'terminal-frame', [head, el('div', 'terminal-sides')]);
  const size = w.size ?? 15;
  host.style.fontSize = size + 'px';
  host.style.setProperty('--stroke', (w.stroke ?? 1) + 'px solid var(--dim-color)');
  host.style.setProperty('--corner', (w.radius ?? 5) + 'px');
  document.body.appendChild(host);
  return {host, update() {}};
}
