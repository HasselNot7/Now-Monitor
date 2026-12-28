// --- stat：单指标大数字（自由画布，HeroUI 风格主值/弱化单位层次 + 告警高亮 + 可选本次峰值） ---
import { el, text, dig, meta, sessionPeak, txt, isHigh, state } from '../core.js';
import { splitUnit } from '../typography.js';

export function makeStat(w) {
  const host = el('div', 'free-stat');
  host.style.fontSize = (w.size ?? 26) + 'px';
  host.style.textAlign = w.align ?? 'left';
  const showPeak = !!(w.show_peak ?? false);
  document.body.appendChild(host);
  return {
    host,
    update() {
      const v = state.HW ? dig(state.HW, w.metric) : null;
      const mt = meta({ metric: w.metric });
      const formatted = txt(v, mt);
      const hi = isHigh(v, mt.warn);
      let valNode;
      if (v == null || w.typography) {
        valNode = el('span', v == null ? 'tmiss' : (hi ? 'tv high' : 'tv'), [text(formatted)]);
      } else {
        const [num, unit] = splitUnit(formatted);
        valNode = el('span', hi ? 'tv high' : 'tv', unit
          ? [text(num), el('span', 'tv-unit', [text(unit)])]
          : [text(formatted)]);
      }
      const peakNodes = [];
      if (showPeak) {
        const pk = sessionPeak(w.metric).max;
        if (pk != null) {
          peakNodes.push(el('span', 'stat-peak' + (isHigh(pk, mt.warn) ? ' high' : ''), [text(' ↑ ' + txt(pk, mt))]));
        }
      }
      host.replaceChildren(
        ...(w.label ? [el('span', 'stat-label', [text(w.label + ' ')])] : []),
        valNode,
        ...peakNodes,
      );
    },
  };
}
