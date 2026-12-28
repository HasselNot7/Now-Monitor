import { el, text, sample, sessionPeak, tail, meta, txt, isHigh } from '../core.js';

export function makeRange(w, language) {
  const host = el('div', 'free-range');
  host.style.width = (w.w ?? 300) + 'px';
  const scope = w.scope ?? 'window';
  const labels = language === 'en'
    ? (scope === 'session' ? ['Min (Run)', 'Avg (Run)', 'Peak'] : ['Min', 'Avg', 'Max'])
    : (scope === 'session' ? ['本次最低', '本次均值', '本次峰值'] : ['最低', '平均', '最高']);
  const values = labels.map(title => {
    const value = el('strong');
    value.style.fontSize = (w.size ?? 18) + 'px';
    host.appendChild(el('div', 'range-cell', [el('span', '', [text(title)]), value]));
    return value;
  });
  document.body.appendChild(host);
  const samples = Math.max(10, Math.min(300, w.samples ?? 30));
  return {
    host,
    update() {
      const mt = meta(w);
      let stats;
      if (scope === 'session') {
        const p = sessionPeak(w.metric);
        stats = [p.min, p.avg, p.max];
      } else {
        const hist = tail(sample(w.metric, samples), samples).filter(Number.isFinite);
        stats = hist.length
          ? [Math.min(...hist), hist.reduce((sum, v) => sum + v, 0) / hist.length, Math.max(...hist)]
          : [null, null, null];
      }
      values.forEach((node, i) => {
        node.textContent = txt(stats[i], mt);
        node.classList.toggle('tmiss', stats[i] == null);
        node.classList.toggle('high', isHigh(stats[i], mt.warn));
      });
    },
  };
}
