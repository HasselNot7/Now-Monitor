// --- icon：内置线性图标原子件 ------------------------------------------------
// 20 个 24×24 线性图标，stroke 跟随文字色（style.color → --text-color）。
// 图标清单的校验端在 hwobs/widgets.py 的 ICON_NAMES，两边以名字为契约。
import { el } from '../core.js';

export const ICON_PATHS = {
  cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1.5v2.5M15 1.5v2.5M9 20v2.5M15 20v2.5M1.5 9H4M1.5 15H4M20 9h2.5M20 15h2.5"/>',
  gpu: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="16.5" cy="12" r="2.2"/><path d="M6 18v2.5M10 18v2.5M2 9.5H1M2 14.5H1"/>',
  temp: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  power: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  bolt: '<path d="M18 3 8 14h6l-4 7 10-11h-6z"/>',
  fan: '<path d="M12 12c-1.5-3.2 0-7 3-7s4 3.5 1 6"/><path d="M12 12c3.2-1.5 7 0 7 3s-3.5 4-6 1"/><path d="M12 12c1.5 3.2 0 7-3 7s-4-3.5-1-6"/><path d="M12 12c-3.2 1.5-7 0-7-3s3.5-4 6-1"/><circle cx="12" cy="12" r="1.5"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  wifi: '<path d="M5 13a10 10 0 0 1 14 0"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 20 0"/><line x1="12" x2="12.01" y1="20" y2="20"/>',
  net: '<path d="M7 16V4m0 0-3 3m3-3 3 3"/><path d="M17 8v12m0 0-3-3m3 3 3-3"/>',
  upload: '<path d="M12 19V5m0 0-5 5m5-5 5 5"/><path d="M5 21h14"/>',
  download: '<path d="M12 5v14m0 0-5-5m5 5 5-5"/><path d="M5 21h14"/>',
  disk: '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
  ram: '<path d="M6 19v-3M10 19v-3M14 19v-3M18 19v-3M8 11V9M16 11V9M12 11V9"/><path d="M2 15h20"/><path d="M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  screen: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
  liquid: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
};

export function makeIcon(w) {
  const size = Math.max(12, Math.min(200, w.size ?? 24));
  const host = el('div', 'free-icon');
  host.style.width = size + 'px';
  host.style.height = size + 'px';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  // var() 只能走 CSS，不能进 presentation 属性
  svg.style.stroke = 'var(--text-color)';
  svg.innerHTML = ICON_PATHS[w.name] || ICON_PATHS.pulse;
  host.appendChild(svg);
  document.body.appendChild(host);
  return { host, update() {} };
}
