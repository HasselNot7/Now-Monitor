import { instrument, TAU } from '../instruments.js';

export function makeFan(w) {
  return instrument(w, w.w ?? 158, w.h ?? 158, ({ g, W, H, D, arc, label, colors, data, phase, f }) => {
    const outerR = D * .458;
    const ringW = Math.max(2.2, D * .032);
    const shroudR = outerR - ringW * 1.15 - Math.max(2.5, D * .03);
    const hasReadout = w.readout !== false;
    const hubR = shroudR * (hasReadout ? .48 : .31);
    const bladeR = shroudR * .91;
    const count = w.blades ?? 7;
    const clamped = Math.max(0, Math.min(1, f));
    const hasVal = Number.isFinite(data.v);

    g.translate(W / 2, H / 2);
    g.lineCap = 'round';

    // 1. 外圈转速进度环（清晰轨道 + 主题进度弧）
    g.save();
    g.globalAlpha = .42;
    arc(outerR, 0, TAU, ringW, colors.track);
    g.restore();
    if (clamped > 0.002) arc(outerR, 0, TAU * clamped, ringW, data.color);

    // 2. 内腔风道底槽与细描边，隔离外环与扇叶
    g.save();
    g.beginPath();
    g.arc(0, 0, shroudR, 0, TAU);
    g.fillStyle = colors.track;
    g.globalAlpha = .16;
    g.fill();
    g.strokeStyle = colors.track;
    g.globalAlpha = .38;
    g.lineWidth = Math.max(1, D * .01);
    g.stroke();
    g.restore();

    // 3. 精密同心叶尖涡轮扇叶（均匀导风间隙 + 贴合内腔的圆弧叶梢）
    g.save();
    g.rotate(phase * TAU * (w.speed ?? 2));
    const rIn = hubR * .92;
    const rOut = shroudR * .89;
    const step = TAU / count;
    const sweep = step * .44;
    const rootSpan = step * .46;
    const tipSpan = step * .62;
    const pt = (rad, ang) => [Math.cos(ang) * rad, Math.sin(ang) * rad];
    const rMid = rIn + (rOut - rIn) * .54;
    const rCorner = rOut * .94;
    const tipCorner = step * .065;

    for (let i = 0; i < count; i++) {
      const a0 = i * step;
      const aRootLead = a0;
      const aRootTrail = a0 + rootSpan;
      const aTipLead = a0 + sweep;
      const aTipTrail = a0 + sweep + tipSpan;
      const [rlx, rly] = pt(rIn, aRootLead);
      const [rtx, rty] = pt(rIn, aRootTrail);
      const [mlx, mly] = pt(rMid, aRootLead + sweep * .32);
      const [mtx, mty] = pt(rMid, aRootTrail + sweep * .48);
      const [clx, cly] = pt(rCorner, aTipLead);
      const [tlx, tly] = pt(rOut, aTipLead + tipCorner);
      const [ttx, tty] = pt(rOut, aTipTrail - tipCorner);
      const [ctx, cty] = pt(rCorner, aTipTrail);
      const [tlPeakX, tlPeakY] = pt(rOut, aTipLead);
      const [ttPeakX, ttPeakY] = pt(rOut, aTipTrail);

      g.beginPath();
      g.moveTo(rlx, rly);
      g.quadraticCurveTo(mlx, mly, clx, cly);
      g.quadraticCurveTo(tlPeakX, tlPeakY, tlx, tly);
      g.arc(0, 0, rOut, aTipLead + tipCorner, aTipTrail - tipCorner);
      g.quadraticCurveTo(ttPeakX, ttPeakY, ctx, cty);
      g.quadraticCurveTo(mtx, mty, rtx, rty);
      g.closePath();

      g.fillStyle = hasVal ? data.color : colors.track;
      g.globalAlpha = hasVal ? .82 : .38;
      g.fill();

      // 叶面迎风边缘细微高光线，增加机械层次
      g.beginPath();
      g.moveTo(rlx, rly);
      g.quadraticCurveTo(mlx, mly, clx, cly);
      g.strokeStyle = '#ffffff';
      g.globalAlpha = hasVal ? .20 : .08;
      g.lineWidth = Math.max(.85, D * .009);
      g.stroke();
    }
    g.restore();

    // 4. 精工哑光轮毂盖
    g.beginPath();
    g.arc(0, 0, hubR, 0, TAU);
    g.fillStyle = colors.bg || '#21252b';
    g.fill();
    g.save();
    g.strokeStyle = colors.track;
    g.globalAlpha = .72;
    g.lineWidth = Math.max(1.2, D * .013);
    g.stroke();
    g.restore();

    if (hasReadout) {
      label(data.value, 0, w.caption ? -outerR * .065 : 0, outerR * .152, colors.text, hubR * 1.66);
      label(w.caption, 0, outerR * .12, outerR * .09, colors.dim, hubR * 1.44, 'caption');
    } else {
      // 无读数时绘制同心精密轴环与中心轴点
      g.save();
      g.beginPath();
      g.arc(0, 0, hubR * .54, 0, TAU);
      g.strokeStyle = hasVal ? data.color : colors.track;
      g.globalAlpha = hasVal ? .55 : .35;
      g.lineWidth = Math.max(1.1, D * .012);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, Math.max(1.8, hubR * .20), 0, TAU);
      g.fillStyle = hasVal ? data.color : colors.track;
      g.globalAlpha = hasVal ? .88 : .45;
      g.fill();
      g.restore();
    }
  }, true);
}
