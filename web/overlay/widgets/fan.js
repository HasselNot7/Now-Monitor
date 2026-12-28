import { instrument, TAU } from '../instruments.js';

export function makeFan(w) {
  return instrument(w, w.w ?? 158, w.h ?? 158, ({ g, W, H, D, arc, label, colors, data, phase, f }) => {
    const r = D * .468, count = w.blades ?? 7;
    const clamped = Math.max(0, Math.min(1, f));
    g.translate(W / 2, H / 2);
    g.lineCap = 'round';

    // HeroUI 风格厚实圆头外转速环
    g.save();
    g.globalAlpha = .52;
    arc(r, 0, TAU, D * .024, colors.track);
    g.restore();
    if (clamped > 0.002) arc(r, 0, TAU * clamped, D * .024, data.color);

    // 极简现代扁平叶片
    g.save();
    g.rotate(phase * TAU * (w.speed ?? 2));
    g.scale(r * .91, r * .91);
    g.fillStyle = Number.isFinite(data.v) ? data.color : colors.track;
    g.globalAlpha = Number.isFinite(data.v) ? .82 : .42;
    for (let i = 0; i < count; i++) {
      g.save();
      g.scale(1, Math.min(1, 7 / count));
      g.beginPath();
      g.moveTo(.32, 0);
      g.bezierCurveTo(.56, -.44, .90, -.35, .90, -.11);
      g.quadraticCurveTo(.89, .20, .79, .22);
      g.quadraticCurveTo(.58, .04, .32, .11);
      g.closePath();
      g.fill();
      g.restore();
      g.rotate(TAU / count);
    }
    g.restore();

    // 哑光扁平中心轮毂盖（1.5px 克制描边）
    const hubR = r * .355;
    g.beginPath(); g.arc(0, 0, hubR, 0, TAU);
    g.fillStyle = colors.bg || '#21252b'; g.fill();
    arc(hubR, 0, TAU, Math.max(1.5, D * .012), colors.track);

    if (w.readout !== false) label(data.value, 0, w.caption ? -r * .065 : 0, r * .152, colors.text, hubR * 1.66);
    label(w.caption, 0, r * .12, r * .09, colors.dim, hubR * 1.44, 'caption');
  }, true);
}
