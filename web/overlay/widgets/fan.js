import { instrument, TAU } from '../instruments.js';

export function makeFan(w) {
  return instrument(w, w.w ?? 158, w.h ?? 158, ({ g, W, H, D, arc, label, colors, data, phase, f }) => {
    const outerR = D * .45;
    const ringW = Math.max(2.2, D * .034);
    const hasReadout = w.readout !== false;
    const count = w.blades ?? 4;
    const clamped = Math.max(0, Math.min(1, f));
    const hasVal = Number.isFinite(data.v);
    const accent = hasVal ? data.color : colors.track;

    g.translate(W / 2, H / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // 1. 单层极简外圈转速进度环
    g.save();
    g.globalAlpha = .36;
    arc(outerR, 0, TAU, ringW, colors.track);
    g.restore();
    if (clamped > 0.002) arc(outerR, 0, TAU * clamped, ringW, data.color);

    // 2. Lucide / HeroUI 极简双色几何扇叶（留白舒展，无多余机械嵌套）
    const bladeR = outerR * (hasReadout ? .76 : .68);
    const hubR = hasReadout ? outerR * .38 : outerR * .145;
    const strokeW = Math.max(1.75, D * .024);

    g.save();
    g.rotate(phase * TAU * (w.speed ?? 2));
    const inner = Math.max(.22, hubR / bladeR);
    const widthScale = Math.min(1, 4.5 / count);
    g.scale(bladeR, bladeR);
    for (let i = 0; i < count; i++) {
      g.save();
      g.scale(1, widthScale);
      g.beginPath();
      g.moveTo(inner, -.06);
      g.bezierCurveTo(inner + .16, -.46, .76, -.52, .96, -.16);
      g.quadraticCurveTo(1.02, .08, .76, .16);
      g.quadraticCurveTo(.44, .16, inner, .06);
      g.closePath();

      // 柔和半透明填充 + 清晰等宽轮廓线（现代双色图标质感）
      g.fillStyle = accent;
      g.globalAlpha = hasVal ? .18 : .10;
      g.fill();
      g.strokeStyle = accent;
      g.globalAlpha = hasVal ? .92 : .48;
      g.lineWidth = strokeW / bladeR;
      g.stroke();
      g.restore();
      g.rotate(TAU / count);
    }
    g.restore();

    // 3. 简洁中心圆点 / 读数区
    g.beginPath();
    g.arc(0, 0, hubR, 0, TAU);
    g.fillStyle = colors.bg || '#21252b';
    g.fill();
    g.save();
    g.strokeStyle = hasReadout ? colors.track : accent;
    g.globalAlpha = hasReadout ? .55 : (hasVal ? .92 : .48);
    g.lineWidth = strokeW;
    g.stroke();
    g.restore();

    if (hasReadout) {
      label(data.value, 0, w.caption ? -outerR * .065 : 0, outerR * .152, colors.text, hubR * 1.66);
      label(w.caption, 0, outerR * .12, outerR * .09, colors.dim, hubR * 1.44, 'caption');
    }
  }, true);
}
