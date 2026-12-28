import { el } from '../core.js';

export function makeClock(w, language) {
  const clock = el('time');
  const date = el('div', 'clock-date');
  const host = el('div', 'free-clock', [clock]);
  host.style.width = (w.w ?? 216) + 'px';
  host.style.textAlign = w.align ?? 'left';
  clock.style.fontSize = (w.size ?? 32) + 'px';
  if (w.date ?? true) host.appendChild(date);
  document.body.appendChild(host);
  const pad = n => String(n).padStart(2,'0');
  return { host, update() {
    const now = new Date();
    const hour = now.getHours();
    const hours = w.hour12 ? hour % 12 || 12 : hour;
    clock.textContent = pad(hours) + ':' + pad(now.getMinutes()) +
      ((w.seconds ?? true) ? ':' + pad(now.getSeconds()) : '') +
      (w.hour12 ? (hour >= 12 ? ' PM' : ' AM') : '');
    const day = language === 'en' ? ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][now.getDay()]
      : '周' + '日一二三四五六'[now.getDay()];
    date.textContent = `${now.getFullYear()}.${pad(now.getMonth()+1)}.${pad(now.getDate())}  ${day}`;
  }};
}
