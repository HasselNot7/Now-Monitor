// --- cards：现代指标卡片网格 --------------------------------------------------
// 现代半透明圆角卡片底板 + 细描边 + 可选图标 + 大数字 + 细圆角进度条 + 平滑 canvas 面积曲线 + 次要行。
// 100% 兼容旧版式 JSON（card_surface=false + brackets=true 可随时还原复古控制台风）。
import {
  cssVar, dig, el, group, HISTORY, isHigh, percent, probe, sample, state,
  SUB_GAP, tail, text,
} from '../core.js';
import { curvePeak, drawScrollCurve, makeScroller } from '../curve.js';
import { ICON_PATHS } from './icon.js';

function makeCardIcon(name) {
  if (!name || !ICON_PATHS[name]) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = ICON_PATHS[name];
  return el('span', 'mc-icon', [svg]);
}

export function makeCards(w) {
  const st = w.style || {};
  const modern = st.card_surface !== false;
  const cardRadius = Math.max(0, Math.min(28, st.card_radius ?? 12));
  const brackets = st.brackets === true;
  const titleSize = Number.isFinite(st.title_size) ? st.title_size : 14;
  const valueSize = Number.isFinite(st.value_size) ? st.value_size : 20;
  const barH = Number.isFinite(st.bar_h) ? Math.max(2, Math.min(20, st.bar_h)) : 6;
  const sparkW = Math.max(40, Math.min(300, st.spark_w ?? 76));
  const sparkH = Math.max(10, Math.min(60, st.spark_h ?? 22));
  const sparkBg = st.spark_bg === true;
  const smooth = st.smooth !== false;

  const states = [];
  const grid = el('div', 'monitor-grid' + (modern ? ' modern' : ''));
  grid.style.gridTemplateColumns = `repeat(${w.cols ?? 4}, minmax(0, 1fr))`;
  grid.style.gridAutoRows = `minmax(${w.item_height ?? 84}px, auto)`;
  grid.style.gap = (w.gap ?? 14) + 'px';

  for (const c of w.items || []) {
    const card = el('div', 'metric-card' + (modern ? ' modern' : ''));
    card.dataset.key = c.key;
    if (modern) card.style.borderRadius = st.card_radius == null ? 'var(--surface-radius,12px)' : cardRadius + 'px';

    const titleWrap = el('span', 'metric-title');
    const ic = makeCardIcon(c.icon);
    if (ic) titleWrap.appendChild(ic);
    const lbl = el('span', 'metric-label', [text(c.label || '')]);
    lbl.style.fontSize = titleSize + 'px';
    titleWrap.appendChild(lbl);

    const value = el('span', 'metric-value', [text('--')]);
    value.style.fontSize = valueSize + 'px';

    const header = el('div', 'metric-header', [titleWrap, value]);
    card.appendChild(header);

    const bar = el('div', 'progress-fill');
    const track = el('div', 'progress-track', [bar]);
    track.style.height = barH + 'px';
    const barRad = Number.isFinite(st.bar_radius) ? Math.max(0, Math.min(20, st.bar_radius)) : (modern && !brackets ? 6 : 2);
    track.style.borderRadius = barRad + 'px';
    bar.style.borderRadius = barRad + 'px';
    const barRow = el('div', 'progress-bar-container');
    if (brackets) barRow.appendChild(el('span', 'mc-brk', [text('[')]));
    barRow.appendChild(track);
    if (brackets) barRow.appendChild(el('span', 'mc-brk', [text(']')]));
    card.appendChild(barRow);

    const subText = el('span', null, [text('--')]);
    let sparkWrap = null;
    let sparkCv = null;
    let scroller = null;
    if (c.spark) {
      sparkWrap = el('div', 'mc-spark' + (sparkBg ? ' boxed' : ''));
      sparkWrap.style.flex = `0 0 ${sparkW}px`;
      sparkWrap.style.height = sparkH + 'px';
      sparkCv = document.createElement('canvas');
      const dpr = window.devicePixelRatio || 1;
      sparkCv.width = sparkW * dpr;
      sparkCv.height = sparkH * dpr;
      sparkCv.style.width = sparkW + 'px';
      sparkCv.style.height = sparkH + 'px';
      sparkCv.getContext('2d').scale(dpr, dpr);
      sparkWrap.appendChild(sparkCv);
      scroller = makeScroller(`card:${c.key}:${c.spark}`, card);
    }
    card.appendChild(el('div', 'metric-sub', [...(sparkWrap ? [sparkWrap] : []), subText]));
    grid.appendChild(card);

    states.push({
      el: card, value, bar, subText, sparkCv, sparkW, sparkH, scroller,
      barMetric: c.bar, barFull: c.bar_full,
      valueDef: c.value, subDef: c.sub, sparkMetric: c.spark,
    });
  }
  document.body.appendChild(grid);

  return {
    host: grid,
    update() {
      for (const c of states) {
        const valStr = group(c.valueDef, false);
        c.value.textContent = valStr || '--';
        c.value.classList.toggle('tmiss', !valStr);

        const subStr = group(c.subDef, true);
        c.subText.textContent = subStr || '--';
        c.subText.classList.toggle('tmiss', !subStr);

        const m = state.byOut.get(c.barMetric) || {};
        const v = state.HW && c.barMetric ? dig(state.HW, c.barMetric) : null;
        const max = c.barFull !== undefined ? c.barFull : (m.range ? m.range[1] : 100);
        const min = m.range ? m.range[0] : 0;
        const pct = percent(v, [min, max]);
        const hi = isHigh(v, m.warn);
        c.bar.style.width = pct + '%';
        c.bar.style.backgroundColor = hi ? 'var(--bar-high)' : 'var(--bar-fill)';
        c.el.classList.toggle('high', hi);
        c.value.classList.toggle('high', hi);

        probe.textContent = c.subText.textContent;
        const room = c.subText.parentElement.clientWidth
          - (c.sparkMetric ? c.sparkW + SUB_GAP : 0);
        c.el.classList.toggle('tight', room > 0 && probe.scrollWidth > room);

        if (c.sparkMetric && c.sparkCv && c.scroller) {
          const sm = state.byOut.get(c.sparkMetric);
          const buf = tail(sample(c.sparkMetric, HISTORY + 1), HISTORY + 1);
          const targetPeak = curvePeak(buf.slice(-HISTORY), sm, false);
          c.scroller.render([targetPeak], (p, peaks) =>
            drawCardSpark(c.sparkCv, c.sparkW, c.sparkH, buf, p, peaks[0], sm, smooth));
        }
      }
    },
  };
}

function drawCardSpark(cv, W, H, buf, p, peak, metric, smooth) {
  const ctx = cv.getContext('2d');
  const cFill = cssVar(cv, '--bar-fill', '#a3be8c');
  const cHigh = cssVar(cv, '--bar-high', '#bf616a');
  ctx.clearRect(0, 0, W, H);
  if (!buf.length) return;
  let lastValid = null;
  for (let i = buf.length - 1; i >= 0; i--) {
    if (Number.isFinite(buf[i])) { lastValid = buf[i]; break; }
  }
  const col = isHigh(lastValid, metric?.warn) ? cHigh : cFill;
  const safePeak = Math.max(1e-6, peak || 1);
  const py = v => H - 2 - (Math.max(0, Math.min(safePeak, v)) / safePeak) * (H - 5);

  drawScrollCurve(ctx, {
    buf, samples: HISTORY, p, left: 2, right: W - 2, top: 0, bottom: H,
    baseY: H, py, color: col, fill: true, fillAlpha: 0.26, lineWidth: 1.6, smooth, tipRadius: 2.1,
  });
}
