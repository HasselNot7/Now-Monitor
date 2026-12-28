import { el, text, sample, tail, meta, percent, txt } from '../core.js';
import { cssGradient, gradientStops, scaleFor, stops } from '../spectrum.js';

export function makeMeter(w) {
  const st = w.style || {};
  const rad = Math.max(0, Math.min(50, st.radius ?? 5));
  const useGrad = st.gradient !== false;
  const trackStyle = w.track_style ?? 'solid';
  const fill = el('div');
  const track = el('div', 'meter-track' + (trackStyle === 'dots' ? ' dotted' : ''), [fill]);
  track.style.borderRadius = rad + 'px';
  fill.style.borderRadius = rad + 'px';
  const value = el('span');
  const host = el('div', 'terminal-meter', [el('b', '', [text(w.label || '')]), track, value]);
  host.style.fontSize = (w.size ?? 15) + 'px';
  track.style.height = (w.thickness ?? 9) + 'px';
  const count = w.count ?? 1;
  if (count > 1) {
    track.style.maskImage = 'linear-gradient(to right, black 80%, transparent 80%)';
    track.style.maskSize = (100 / count) + '% 100%';
  }
  document.body.appendChild(host);
  return {
    host,
    update() {
      const mt = meta(w);
      const samples = tail(sample(w.metric, 60), 60);
      const v = samples.at(-1);
      const pct = percent(v, scaleFor(w, mt, samples));
      const [low, , high] = stops(host, w);
      fill.style.background = useGrad
        ? cssGradient('to right', gradientStops(host, w))
        : (pct >= 90 ? high : low);
      fill.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      value.textContent = txt(v, mt);
      value.style.color = pct >= 90 ? high : 'var(--text-color)';
    },
  };
}
