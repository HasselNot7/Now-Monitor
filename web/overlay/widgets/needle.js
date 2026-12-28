import { instrument, polar, TAU } from '../instruments.js';
import { gradientStops, sampleRamp } from '../spectrum.js';

export function makeNeedle(w) {
  const useGrad = w.style?.gradient === true;
  const inst = instrument(w, w.w ?? 220, w.h ?? 178, ({ g, W, H, arc, line, label, colors, data, f }) => {
    const r = Math.min(W * .46, H * .56), a = -2.27, sweep = 4.54, ticks = w.ticks ?? 10;
    const red = a + sweep * (w.redline ?? 80) / 100;
    const clamped = Math.max(0, Math.min(1, f));
    const angle = a + clamped * sweep;
    const arcW = r * .06;
    const ramp = useGrad ? gradientStops(inst.host, w) : null;
    const liveCol = ramp ? sampleRamp(ramp, clamped) : (angle >= red ? colors.high : data.color);

    g.translate(W / 2, H * .58);
    g.lineCap = 'round';

    // HeroUI 现代厚实圆头轨道 + 进度弧 + 红线区
    g.save();
    g.globalAlpha = .55;
    arc(r, a, a + sweep, arcW, colors.track);
    g.restore();

    if (clamped > 0.002) {
      if (ramp) {
        const steps = Math.max(6, Math.ceil(clamped * 32));
        for (let s = 0; s < steps; s++) {
          const f0 = (s / steps) * clamped;
          const f1 = ((s + 1) / steps) * clamped;
          const endA = s < steps - 1 ? a + f1 * sweep + 0.012 : a + clamped * sweep;
          arc(r, a + f0 * sweep, endA, arcW, sampleRamp(ramp, (f0 + f1) * 0.5));
        }
      } else {
        arc(r, a, Math.min(angle, red), arcW, data.color);
        if (angle > red) arc(r, red, angle, arcW, colors.high);
      }
    }

    // 柔和提示红线区段
    g.save();
    g.globalAlpha = angle >= red ? 1 : .42;
    arc(r, red + .03, a + sweep, arcW, colors.high);
    g.restore();

    // 极简现代刻度（缩进主轨道内侧，清晰克制）
    for (let i = 0; i <= ticks * 4; i++) {
      const ang = a + sweep * i / (4 * ticks), major = i % 4 === 0;
      const inRed = ang >= red - 1e-4;
      g.save();
      g.globalAlpha = major ? .72 : .26;
      line(
        polar(r * (major ? .76 : .825), ang),
        polar(r * .875, ang),
        inRed ? colors.high : major ? colors.text : colors.dim,
        r * (major ? .018 : .009),
      );
      g.restore();
    }

    // 极简几何锥形指针
    g.save();
    g.rotate(angle);
    g.beginPath();
    g.moveTo(-r * .024, r * .11);
    g.lineTo(-r * .009, -r * .70);
    g.lineTo(0, -r * .74);
    g.lineTo(r * .009, -r * .70);
    g.lineTo(r * .024, r * .11);
    g.closePath();
    g.fillStyle = liveCol;
    g.fill();
    g.restore();

    // 扁平双圈精密轴帽
    g.beginPath(); g.arc(0, 0, r * .085, 0, TAU);
    g.fillStyle = colors.text; g.fill();
    g.beginPath(); g.arc(0, 0, r * .048, 0, TAU);
    g.fillStyle = colors.bg || '#21252b'; g.fill();

    const valSz = w.typography?.value?.size || .24 * r;
    const capSz = w.typography?.caption?.size || .11 * r;
    const capY = Math.min(H * .42 - capSz * .55, Math.max(.63 * r, .38 * r + valSz * .45 + capSz * .45));
    if (w.readout !== false) label(data.value, 0, .38 * r, .24 * r, colors.text, r * 1.12);
    label(w.caption, 0, capY, .11 * r, colors.dim, r * 1.25, 'caption');
  });
  return inst;
}
