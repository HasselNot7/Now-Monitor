import { state } from '../core.js';
import { instrument } from '../instruments.js';
import { gradientStops, sampleRamp } from '../spectrum.js';
import { canvasFont, formatFor } from '../typography.js';

function rrect(g, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, rad);
  else g.rect(x, y, w, h);
}

export function makeCores(w) {
  const layout = w.layout ?? 'cards';
  const st = w.style || {};
  const maxRad = Math.max(0, Math.min(24, st.radius ?? 8));
  const useGrad = st.gradient !== false;
  const showIndex = st.show_index !== false;
  const showBar = st.show_bar !== false;

  // 为 btop 紧凑终端行维护每核短历史（10 帧盲文微波形）
  const histCap = 10;
  const coreHist = [];
  let lastTick = -1;

  const inst = instrument(w, w.w ?? 384, w.h ?? 180, ({ g, W, H, label, colors }) => {
    const offset = w.offset ?? 0;
    const values = (state.HW?.logical_cpu || []).slice(offset, offset + (w.limit ?? 64));
    if (!values.length) return label('CPU —', W / 2, H / 2, Math.min(15, H * .45), colors.dim, W, 'caption');

    if (lastTick !== state.tickSeq) {
      lastTick = state.tickSeq;
      for (let i = 0; i < values.length; i++) {
        if (!coreHist[i]) coreHist[i] = [];
        coreHist[i].push(Number.isFinite(values[i]) ? values[i] : 0);
        if (coreHist[i].length > histCap) coreHist[i].shift();
      }
    }

    const ramp = useGrad ? gradientStops(inst.host, w) : null;

    // --- btop 紧凑终端行风格：C0 ··:.: 14% 多列密集排布 ----------------------
    if (layout === 'btop') {
      const target = Math.sqrt(values.length * W / H / 4.2);
      let auto = 1, best = Infinity;
      for (let n = 1; n <= values.length; n++) {
        const unused = Math.ceil(values.length / n) * n - values.length;
        const score = Math.abs(Math.log(n / Math.max(1, target))) + 1.6 * unused / values.length;
        if (score < best) { best = score; auto = n; }
      }
      const cols = Math.min(values.length, (w.columns ?? 0) || auto);
      const rows = Math.ceil(values.length / cols);
      const dx = W / cols, dy = H / rows;
      const baseFont = getComputedStyle(inst.host).fontFamily || '"JetBrains Mono", monospace';
      const lblFmt = formatFor(w, 'label', 0);
      const valFmt = formatFor(w, 'value', 0);
      const fontPx = Math.max(9.5, Math.min(13.5, dy * 0.64, dx * 0.135));
      const lblPx = Math.min(dy * 0.82, lblFmt.size || fontPx);
      const valPx = Math.min(dy * 0.82, valFmt.size || fontPx);
      const padX = Math.min(8, dx * 0.06);

      values.forEach((v, i) => {
        // btop 按列从上到下编号（C0, C1, C2... 纵排），更符合真实 btop 观感
        const col = Math.floor(i / rows);
        const row = i % rows;
        const x = col * dx + padX;
        const y = row * dy;
        const cw = Math.max(20, dx - padX * 2);
        const cy = y + dy / 2;
        const ok = Number.isFinite(v);
        const ratio = ok ? Math.max(0, Math.min(1, v / 100)) : 0;
        const hot = ok && v >= 75;
        const colVal = ramp ? sampleRamp(ramp, ratio) : (hot ? colors.high : colors.accent);

        const idxText = 'C' + (offset + i);
        const idxW = showIndex ? Math.max(22, lblPx * 2.15) : 0;
        const pctW = Math.max(28, valPx * 2.9);

        g.save();
        g.textBaseline = 'middle';
        if (showIndex) {
          g.font = canvasFont({ ...lblFmt, size: lblPx }, baseFont, lblPx, 600);
          g.textAlign = 'left';
          g.fillStyle = lblFmt.color || colors.text;
          g.globalAlpha = lblFmt.color ? 1 : 0.78;
          g.fillText(idxText, x, cy, idxW);
        }

        // 中间盲文点阵微波形（紧贴基线，随核心负载平滑渐变）
        const sparkX = x + idxW + 2;
        const sparkW = cw - idxW - pctW - 6;
        if (showBar && sparkW >= 14) {
          const hist = coreHist[i] || [ok ? v : 0];
          const slots = Math.max(4, Math.min(histCap, Math.floor(sparkW / 3.4)));
          const slotW = sparkW / slots;
          const dotH = Math.max(1.3, Math.min(2.1, dy * 0.11));
          const dotW = Math.max(1.3, Math.min(2.1, slotW * 0.52));
          const maxDotsY = Math.max(3, Math.min(5, Math.floor((dy - 4) / (dotH + 1.3))));
          const stepY = dotH + 1.3;
          const baseY = cy + (maxDotsY * stepY) * 0.5 - dotH;

          for (let s = 0; s < slots; s++) {
            const hi = hist.length - slots + s;
            const sv = hi >= 0 ? hist[hi] : null;
            const sx = sparkX + s * slotW + (slotW - dotW) * 0.5;
            if (sv == null) {
              g.globalAlpha = 0.28;
              g.fillStyle = colors.dim;
              g.fillRect(sx, baseY, dotW, dotH);
              continue;
            }
            const sf = Math.max(0, Math.min(1, sv / 100));
            const lit = Math.max(1, Math.round(sf * maxDotsY));
            g.globalAlpha = 0.95;
            for (let r = 0; r < lit; r++) {
              const lvl = maxDotsY > 1 ? r / (maxDotsY - 1) : sf;
              g.fillStyle = ramp ? sampleRamp(ramp, Math.max(lvl * 0.7, sf)) : colVal;
              g.fillRect(sx, baseY - r * stepY, dotW, dotH);
            }
          }
        }

        // 右对齐百分比读数（高负载变红/渐变色）
        g.font = canvasFont({ ...valFmt, size: valPx }, baseFont, valPx, hot ? 700 : 600);
        g.textAlign = 'right';
        g.globalAlpha = ok ? 1 : 0.45;
        g.fillStyle = hot ? colVal : (valFmt.color || colors.text);
        g.fillText(ok ? Math.round(v) + '%' : '—', x + cw, cy, pctW);
        g.restore();
      });
      return;
    }

    // --- HeroUI 现代圆角卡片网格风格 -----------------------------------------
    const target = Math.sqrt(values.length * W / H / 1.8);
    let auto = 1, best = Infinity;
    for (let n = 1; n <= values.length; n++) {
      const unused = Math.ceil(values.length / n) * n - values.length;
      const score = Math.abs(Math.log(n / target)) + 2 * unused / values.length;
      if (score < best) { best = score; auto = n; }
    }
    const cols = Math.min(values.length, (w.columns ?? 0) || auto);
    const dx = W / cols, dy = H / Math.ceil(values.length / cols);
    const gap = Math.min(4, dx * .09, dy * .09);

    values.forEach((v, i) => {
      const x = i % cols * dx + gap, y = Math.floor(i / cols) * dy + gap;
      const a = Math.max(2, dx - gap * 2), b = Math.max(2, dy - gap * 2);
      const rad = Math.min(maxRad, a / 2, b / 2);
      const ok = Number.isFinite(v);
      const ratio = ok ? Math.max(0, Math.min(1, v / 100)) : 0;
      const hot = ok && v >= 85;
      const warm = ok && v >= 55;
      const c = ramp
        ? sampleRamp(ramp, ratio)
        : (hot ? colors.high : colors.accent);

      g.save();
      rrect(g, x, y, a, b, rad);
      g.fillStyle = colors.bg || colors.track;
      g.globalAlpha = .72;
      g.fill();

      if (ok) {
        g.globalAlpha = .08 + .24 * ratio;
        g.fillStyle = c;
        g.fill();

        g.globalAlpha = hot ? .62 : warm ? .40 : .22;
        g.strokeStyle = ratio > 0.2 ? c : colors.text;
        g.lineWidth = 1;
        rrect(g, x + .5, y + .5, Math.max(1, a - 1), Math.max(1, b - 1), Math.max(0, rad - .5));
        g.stroke();

        if (showBar && b >= 14) {
          const padX = Math.min(7, a * .13);
          const barH = Math.max(2.5, Math.min(4, b * .10));
          const barW = Math.max(1, a - padX * 2);
          const by = y + b - barH - Math.min(5, b * .12);
          g.globalAlpha = .65;
          g.fillStyle = colors.track;
          rrect(g, x + padX, by, barW, barH, barH / 2);
          g.fill();

          if (ratio > 0.01) {
            g.globalAlpha = 1;
            g.fillStyle = c;
            rrect(g, x + padX, by, Math.min(barW, Math.max(barH, barW * ratio)), barH, barH / 2);
            g.fill();
          }
        }
      } else {
        g.globalAlpha = .12;
        g.strokeStyle = colors.text;
        g.lineWidth = 1;
        rrect(g, x + .5, y + .5, Math.max(1, a - 1), Math.max(1, b - 1), Math.max(0, rad - .5));
        g.stroke();
      }
      g.restore();

      if (b >= 16 && a >= 26) {
        const size = Math.min(15, b * .42, a * .24);
        const value = ok ? Math.round(v) + '%' : '—';
        const ty = showBar ? y + b * .41 : y + b * .5;
        const prefix = showIndex && a >= 58 ? 'C' + (offset + i) + ' ' : '';
        label(value, x + a / 2, ty, size, hot ? colors.high : colors.text, a * .84, 'value', i, prefix);
      }
    });
  });
  return inst;
}
