import { instrument, polar, channel, TAU } from '../instruments.js';

export function makeRadar(w) {
  return instrument(w, w.w ?? 260, w.h ?? 230, ({ g, W, H, D, line, label, colors }) => {
    const items = (w.metrics || []).map((m, i) => channel(m, colors, i));
    if (items.length < 3) return;
    const r = Math.min(W * .325, H * .315), levels = w.levels ?? 4;
    g.translate(W / 2, H / 2);
    const point = (i, k) => polar(r * k, TAU * i / items.length);

    function tracePoly(factor) {
      g.beginPath();
      items.forEach((v, i) => {
        const [x, y] = point(i, factor(v));
        i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      });
      g.closePath();
    }

    // 极简发丝同心网格
    for (let l = 1; l <= levels; l++) {
      const outer = l === levels;
      g.save();
      tracePoly(() => l / levels);
      g.globalAlpha = outer ? .55 : .24;
      g.strokeStyle = colors.track;
      g.lineWidth = outer ? 1.2 : 1;
      g.stroke();
      g.restore();
    }

    g.save();
    g.globalAlpha = .32;
    items.forEach((_, i) => line([0, 0], point(i, 1), colors.track, 1));
    g.restore();

    // HeroUI flat 柔和填充 + 利落描边
    g.save();
    tracePoly(v => Math.max(.04, v.fraction));
    g.globalAlpha = .16;
    g.fillStyle = colors.accent;
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = colors.accent;
    g.lineWidth = Math.max(1.8, D * .01);
    g.lineJoin = 'round';
    g.stroke();
    g.restore();

    // 带干净镂空底圈的现代矢量顶点节点
    const baseLbl = D * .048, baseVal = D * .054;
    for (const [i, v] of items.entries()) {
      const [x, y] = point(i, 1.26);
      const [px, py] = point(i, Math.max(.04, v.fraction));
      if (Number.isFinite(v.v)) {
        const dotR = Math.max(3, D * .018);
        g.beginPath(); g.arc(px, py, dotR + 1.8, 0, TAU);
        g.fillStyle = colors.bg || '#282c34'; g.fill();
        g.beginPath(); g.arc(px, py, dotR, 0, TAU);
        g.fillStyle = v.color; g.fill();
      }
      const lblSz = w.typography?.['label' + i]?.size || w.typography?.label?.size || baseLbl;
      const valSz = w.typography?.['value' + i]?.size || w.typography?.value?.size || baseVal;
      const maxLblW = W * .19, maxValW = W * .20;
      const halfSpan = w.readout === false ? lblSz * .55 : Math.max(D * .036, (lblSz + valSz) * .32);
      const padY = w.readout === false ? lblSz * .6 : halfSpan + Math.max(lblSz, valSz) * .55;
      const cx = Math.max(-W / 2 + maxValW * .52, Math.min(W / 2 - maxValW * .52, x));
      const cy = Math.max(-H / 2 + padY, Math.min(H / 2 - padY, y));
      label(v.name, cx, cy - (w.readout === false ? 0 : halfSpan), baseLbl, v.color, maxLblW, 'label', i);
      if (w.readout !== false) label(v.value, cx, cy + halfSpan, baseVal, colors.text, maxValW, 'value', i);
    }

    label(w.caption, 0, 0, D * .046, colors.dim, D * .42, 'caption');
  });
}
