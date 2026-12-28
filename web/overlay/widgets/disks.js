// --- disks：磁盘读写速率与温度面板（消费 /hw.json 的 HW.disk 数组） -----------
// 支持中英文（language），自动呈现所有导出磁盘的型号、温度与实时读写速率。
import { el, state } from '../core.js';
import { ICON_PATHS } from './icon.js';

const TEMP_HIGH = 65;

function makeDiskIcon() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = ICON_PATHS.disk;
  return svg;
}

export function makeDisks(w, language) {
  const W = Math.max(120, w.w ?? 360);
  const rowH = Math.max(18, Math.min(60, w.row_h ?? 28));
  const maxRows = Math.max(1, Math.min(12, w.max_rows ?? 4));
  const showTemp = (w.show_temp ?? true) !== false;
  const warnTemp = Math.max(30, Math.min(120, w.warn_temp ?? 65));
  const showRate = (w.show_rate ?? true) !== false;
  const zebra = !!(w.style && w.style.zebra);
  const en = language === 'en';

  const host = el('div', 'free-disks' + (zebra ? ' zebra' : ''));
  host.style.width = W + 'px';
  document.body.appendChild(host);

  return {
    host,
    update() {
      const list = Array.isArray(state.HW && state.HW.disk) ? state.HW.disk.slice(0, maxRows) : [];
      host.replaceChildren();
      if (!list.length) {
        const empty = el('div', 'disk-row tmiss');
        empty.style.minHeight = rowH + 'px';
        const ic = el('span', 'disk-ic', [makeDiskIcon()]);
        const txtNode = el('span', 'disk-name');
        txtNode.textContent = en ? 'No disk sensors (SDSK* / THDD*)' : '未检测到磁盘传感器（SDSK* / THDD*）';
        empty.appendChild(ic);
        empty.appendChild(txtNode);
        host.appendChild(empty);
        return;
      }
      list.forEach((d, idx) => {
        const row = el('div', 'disk-row' + (idx % 2 ? ' odd' : ''));
        row.style.minHeight = rowH + 'px';
        const ic = el('span', 'disk-ic', [makeDiskIcon()]);
        const name = el('span', 'disk-name');
        name.textContent = d.name || `Disk ${idx + 1}`;
        row.appendChild(ic);
        row.appendChild(name);

        if (showRate) {
          const r = d.read == null ? '--' : d.read.toFixed(1);
          const wr = d.write == null ? '--' : d.write.toFixed(1);
          const rate = el('span', 'disk-rate');
          const idle = (d.read || 0) < 0.05 && (d.write || 0) < 0.05;
          rate.classList.toggle('idle', idle);
          rate.textContent = `R ${r} · W ${wr} MB/s`;
          row.appendChild(rate);
        }
        if (showTemp) {
          const t = el('span', 'disk-temp');
          if (d.temp == null) {
            t.textContent = '--';
            t.classList.add('tmiss');
          } else {
            t.textContent = Math.round(d.temp) + ' °C';
            t.classList.toggle('high', d.temp >= warnTemp);
          }
          row.appendChild(t);
        }
        host.appendChild(row);
      });
    },
  };
}
