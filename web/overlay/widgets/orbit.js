import { percent } from '../core.js';
import { instrument, polar, TAU } from '../instruments.js';
import { gradientStops, sampleRamp } from '../spectrum.js';

export function makeOrbit(w) {
  const useGrad = w.style?.gradient === true;
  const inst = instrument(w, w.w ?? 192, w.h ?? 192, ({ g, W, H, D, data, colors, arc, line, label }) => {
    const n = w.samples ?? 90, r = .482 * D, inner = r - D * (w.depth ?? 28) / 100;
    const clamped = Math.max(0, Math.min(1, data.fraction));
    const ramp = useGrad ? gradientStops(inst.host, w) : null;

    g.translate(W / 2, H / 2);
    g.lineCap = 'round';
    const size = Math.max(1.2, inner * TAU / n * .60);

    // 极简低对比底槽射线
    g.save();
    g.globalAlpha = .26;
    for (let i = 0; i < n; i++) {
      const angle = i * TAU / n;
      line(polar(inner, angle), polar(r, angle), colors.track, size);
    }
    g.restore();

    // 清晰圆头历史射线（支持自定义渐变色带或三段负载色）
    for (let i = 0; i < n; i++) {
      const v = data.values[i - n + data.values.length];
      if (!Number.isFinite(v)) continue;
      const angle = i * TAU / n;
      const f = percent(v, data.range) / 100;
      const tip = inner + (r - inner) * Math.max(.05, f);
      const col = ramp
        ? sampleRamp(ramp, f)
        : (f > .85 ? colors.high : f > .6 ? colors.second : data.color);
      line(polar(inner, angle), polar(tip, angle), col, size);
    }

    // HeroUI 风格内进度环（清晰圆头、克制底槽）
    const ringR = inner * .89;
    g.save();
    g.globalAlpha = .45;
    arc(ringR, 0, TAU, Math.max(1.5, D * .014), colors.track);
    g.restore();
    if (clamped > 0.002) {
      arc(ringR, 0, TAU * clamped, Math.max(1.8, D * .016), ramp ? sampleRamp(ramp, clamped) : data.color);
    }

    if (w.readout !== false) label(data.value, 0, w.caption ? -inner * .13 : 0, inner * .50, colors.text, inner * 1.44);
    label(w.caption, 0, inner * .38, inner * .22, colors.dim, inner * 1.28, 'caption');
  });
  return inst;
}
