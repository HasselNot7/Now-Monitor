import { instrument, TAU } from '../instruments.js';

export function makeLiquid(w) {
  return instrument(w, w.w ?? 180, w.h ?? 180, ({ g, W, H, D, arc, label, data, colors, f, phase }) => {
    g.translate(W / 2, H / 2);
    g.lineCap = 'round';
    const outerR = D * .468;
    const r = D * .418;
    const clamped = Math.max(0, Math.min(1, f));

    // HeroUI 风格粗圆头外进度环（与内腔留出呼吸间隙，哑光无发光）
    g.save();
    g.globalAlpha = .55;
    arc(outerR, 0, TAU, D * .024, colors.track);
    g.restore();
    if (clamped > 0.002) {
      arc(outerR, 0, clamped * TAU, D * .024, data.color);
    }

    // 哑光内腔容器 + 干净双层平面波浪
    g.save();
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip();

    g.fillStyle = colors.bg || '#1c2026';
    g.globalAlpha = .45;
    g.fillRect(-r, -r, r * 2, r * 2);

    const amp = D * Math.min((w.amplitude ?? 5) / 100, clamped * .55, (1 - clamped) * .55);
    const speed = w.speed ?? 3;
    const baseY = r * (1 - 2 * clamped);

    for (let layer = 0; layer < 2; layer++) {
      const pts = [];
      for (let i = 0; i <= 84; i++) {
        const x = i / 84;
        const y = baseY + amp * Math.sin(x * TAU * (1.05 + layer * .42) + phase * speed * (layer ? -.7 : .52) + layer * 1.5);
        pts.push([(2 * x - 1) * r, y]);
      }
      g.beginPath();
      g.moveTo(-r, r);
      for (const [px, py] of pts) g.lineTo(px, py);
      g.lineTo(r, r);
      g.closePath();
      g.fillStyle = data.color;
      g.globalAlpha = layer ? .30 : .15;
      g.fill();

      // 前浪克制 1.5px 扁平液面线（清晰界定液位）
      if (layer === 1 && clamped > 0.02 && clamped < 0.98) {
        g.beginPath();
        pts.forEach(([px, py], i) => (i === 0 ? g.moveTo(px, py) : g.lineTo(px, py)));
        g.globalAlpha = .85;
        g.strokeStyle = data.color;
        g.lineWidth = 1.5;
        g.stroke();
      }
    }
    g.restore();

    // 1px 发丝内腔边框
    g.save();
    g.globalAlpha = .55;
    arc(r, 0, TAU, 1, colors.track);
    g.restore();

    const valSz = w.typography?.value?.size || D * .20;
    const capSz = w.typography?.caption?.size || D * .076;
    const capY = Math.min(r * .72, Math.max(D * .13, valSz * .36 + capSz * .55));
    const valY = w.caption ? Math.max(-r * .38, -Math.max(D * .05, capSz * .45)) : 0;
    if (w.readout !== false) label(data.value, 0, valY, D * .20, colors.text, D * .72);
    label(w.caption, 0, capY, D * .076, colors.dim, D * .62, 'caption');
  }, true);
}
