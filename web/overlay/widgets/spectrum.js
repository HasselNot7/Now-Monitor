import { state, percent } from '../core.js';
import { instrument } from '../instruments.js';
import { canvasGradient, gradientStops, sampleRamp } from '../spectrum.js';

function pillRect(g, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  if (rad > 0.2 && g.roundRect) g.roundRect(x, y, w, h, rad);
  else g.rect(x, y, w, h);
  g.fill();
}

export function makeSpectrum(w) {
  const n = w.samples ?? 36;
  const st = w.style || {};
  const maxRad = Math.max(0, Math.min(20, st.radius ?? 3));
  const useGrad = st.gradient === true;
  const peaks = Array(n).fill(0), held = Array(n).fill(0);
  let lastTick = -1;
  const inst = instrument(w, w.w ?? 320, w.h ?? 100, ({ g, W, H, data, colors }) => {
    const dx = W / n, width = Math.max(2, dx * .66);
    const radius = Math.min(maxRad, width * .5);
    const ramp = useGrad ? gradientStops(inst.host, w) : null;
    const grad = ramp ? canvasGradient(g, 0, H, 0, 0, ramp) : null;

    for (let i = 0; i < n; i++) {
      const v = data.values[i - n + data.values.length];
      const x = dx * (i + .17);
      const h = percent(v, data.range) / 100;

      g.fillStyle = colors.track;
      pillRect(g, x, H - 2.5, width, 2.5, Math.min(radius, 1.25));

      if (lastTick !== state.tickSeq) {
        if (h >= peaks[i]) { peaks[i] = h; held[i] = w.hold ?? 2; }
        else if (held[i] > 0) held[i]--;
        else peaks[i] = Math.max(h, peaks[i] - (w.decay ?? 9) / 100);
      }
      if (!Number.isFinite(v)) continue;

      const barH = Math.max(3, (H - 5) * h);
      g.fillStyle = grad || (h >= .85 ? colors.high : h >= .6 ? colors.second : data.color);
      pillRect(g, x, H - barH, width, barH, radius);

      const py = Math.max(0, H - (H - 5) * peaks[i] - 4.5);
      g.fillStyle = ramp ? sampleRamp(ramp, peaks[i]) : (peaks[i] >= .85 ? colors.high : colors.text);
      pillRect(g, x, py, width, 2.2, Math.min(radius, 1.1));
    }
    lastTick = state.tickSeq;
  });
  return inst;
}
