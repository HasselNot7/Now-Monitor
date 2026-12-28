import { instrument, channel, TAU } from '../instruments.js';

export function makeRings(w) {
  return instrument(w, w.w ?? 210, w.h ?? 210, ({ g, W, H, D, arc, label, colors }) => {
    const items = (w.metrics || []).map((m, i) => channel(m, colors, i));
    if (!items.length) return;
    g.translate(W / 2, H / 2);
    g.lineCap = 'round';
    const band = Math.min(D * .23, D * .082 * items.length);
    const step = band / items.length;
    const width = Math.max(2.5, step * (1 - (w.gap ?? 22) / 100));

    // HeroUI CircularProgress 风格：干净圆头粗轨道 + 纯色弧线
    for (const [i, v] of items.entries()) {
      const r = D * .482 - step * (i + .5);
      const clamped = Math.max(0, Math.min(1, v.fraction));

      g.save();
      g.globalAlpha = .48;
      arc(r, 0, TAU, width, colors.track);
      g.restore();

      if (clamped > 0.002) {
        arc(r, 0, clamped * TAU, width, v.color);
      }
    }

    // 中心图例行：柔和色点 + 弱化名称 + 清晰加粗数值
    const innerR = Math.max(D * .17, D * .482 - band - D * .025);
    const h = Math.min(D * .088, innerR * 1.18 / Math.max(1, items.length + (w.caption ? .75 : 0)));
    const startY = w.caption ? h * .38 : 0;
    for (const [i, v] of items.entries()) {
      if (w.readout !== false) {
        const y = (i - (items.length - 1) / 2) * h + startY;
        label(v.value, 0, y, h * .72, v.color, innerR * 1.62, 'value', i, v.name + ' ');
      }
    }
    label(w.caption, 0, w.readout === false ? 0 : -innerR * .58, Math.min(D * .054, innerR * .23), colors.dim, innerR * 1.35, 'caption');
  });
}
