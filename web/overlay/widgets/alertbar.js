// --- alertbar：可自定义规则与告警方式的告警状态条 -----------------------------
// 支持两层触发：
//   1) 用户自定义规则 items[]：{metric, op(">="|"<="|"zero"|"nonzero"), value?, level("high"|"warn"), message?}
//      阈值按显示口径（原始值 ÷ divide，不四舍五入），与 dynicon 口径一致。
//   2) auto_warn=true（默认）：同时巡检注册表默认 warn 阈值与 AIDA64/服务连接态。
// 告警视觉模式 effect：glow（发光边框）/ solid（实心高亮条）/ minimal（极简闪烁）。
import { dig, el, isHigh, meta, state, txt } from '../core.js';
import { ICON_PATHS } from './icon.js';

function makeSvg(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = path;
  return svg;
}

function ruleHit(rule, shown) {
  if (typeof shown !== 'number' || !Number.isFinite(shown)) return false;
  const op = rule.op || '>=';
  if (op === 'zero') return shown === 0;
  if (op === 'nonzero') return shown !== 0;
  if (typeof rule.value !== 'number' || !Number.isFinite(rule.value)) return false;
  return op === '<=' ? shown <= rule.value : shown >= rule.value;
}

export function makeAlertbar(w, language) {
  const W = Math.max(120, w.w ?? 320);
  const size = Math.max(10, Math.min(32, w.size ?? 14));
  const okText = w.ok_text ?? 'SYSTEMS NOMINAL';
  const effect = w.effect ?? 'glow';
  const autoWarn = (w.auto_warn ?? true) !== false;
  const showHistory = !!(w.show_history ?? false);
  const hideOk = !!(w.hide_ok ?? false);
  const previewAlert = !!(w.preview_alert ?? false);
  const pulse = !(w.style && w.style.pulse === false);
  const en = language === 'en';
  const rules = Array.isArray(w.items) ? w.items.filter(r => r && typeof r === 'object' && r.metric) : [];

  const host = el('div', `free-alertbar eff-${effect}` + (pulse ? ' pulse' : ''));
  host.style.width = W + 'px';
  if (Number.isFinite(w.style?.radius)) {
    host.style.borderRadius = Math.max(0, Math.min(50, w.style.radius)) + 'px';
  }
  host.style.fontSize = size + 'px';

  const icWrap = el('span', 'ab-ic');
  const msg = el('span', 'ab-msg');
  const histBadge = el('span', 'ab-hist');
  host.appendChild(icWrap);
  host.appendChild(msg);
  if (showHistory) host.appendChild(histBadge);
  document.body.appendChild(host);

  let lastIcon = '';
  let triggerCount = 0;
  let wasAlerting = false;
  let lastSummary = '';
  let lastTime = '';
  const setIcon = name => {
    if (lastIcon === name) return;
    lastIcon = name;
    icWrap.replaceChildren(makeSvg(ICON_PATHS[name] || ICON_PATHS.shield));
  };

  return {
    host,
    update() {
      const alerts = [];
      let stateKind = 'ok';
      const raise = (lvl, textStr) => {
        if (lvl === 'high' || stateKind === 'ok') stateKind = lvl;
        alerts.push(textStr);
      };

      if (!state.HW) {
        if (autoWarn) raise('high', en ? 'Service Offline' : '监控服务离线');
      } else {
        if (autoWarn && state.HW.degraded) {
          raise('warn', en ? 'AIDA64 Offline' : 'AIDA64 未连接');
        }
        // 1) 自定义规则优先
        const customCovered = new Set();
        for (const r of rules) {
          const mt = meta({ metric: r.metric });
          const raw = dig(state.HW, r.metric);
          const shown = typeof raw === 'number' && Number.isFinite(raw) ? raw / (mt.divide || 1) : null;
          if (ruleHit(r, shown)) {
            customCovered.add(r.metric);
            const label = (r.message && String(r.message).trim()) || mt.name || r.metric;
            raise(r.level === 'warn' ? 'warn' : 'high', `${label} ${txt(raw, mt)}`);
          }
        }
        // 2) 自动巡检注册表默认 warn 阈值
        if (autoWarn) {
          for (const [path, m] of state.byOut.entries()) {
            if (!m || !m.warn || customCovered.has(path)) continue;
            const v = dig(state.HW, path);
            if (v != null && isHigh(v, m.warn)) {
              const mt = meta({ metric: path });
              raise('high', `${m.name || path} ${txt(v, mt)}`);
            }
          }
        }
      }

      if (previewAlert && state.PREVIEW && alerts.length === 0) {
        if (rules.length) {
          const r = rules[0];
          const mt = meta({ metric: r.metric });
          const label = (r.message && String(r.message).trim()) || mt.name || r.metric;
          const sampleVal = typeof r.value === 'number' ? r.value * (mt.divide || 1) : null;
          raise(r.level === 'warn' ? 'warn' : 'high',
            sampleVal != null ? `${label} ${txt(sampleVal, mt)}` : label);
        } else {
          raise('high', en ? 'CPU Temp 96 °C' : 'CPU 温度 96 °C');
          raise('high', en ? 'GPU Hotspot 92 °C' : 'GPU 热点 92 °C');
        }
      }

      const isOk = alerts.length === 0;
      host.classList.toggle('high', stateKind === 'high');
      host.classList.toggle('warn', stateKind === 'warn');
      host.classList.toggle('ok', isOk);
      host.classList.toggle('ab-hidden', isOk && hideOk && !state.PREVIEW);
      host.classList.toggle('ab-ghost', isOk && hideOk && state.PREVIEW);

      if (isOk) {
        wasAlerting = false;
        setIcon('shield');
        msg.textContent = okText || (en ? 'SYSTEMS NOMINAL' : '系统运行正常');
        if (showHistory) {
          if (triggerCount > 0) {
            histBadge.textContent = en ? `×${triggerCount} · ${lastTime} ${lastSummary}` : `×${triggerCount} · ${lastTime} ${lastSummary}`;
            histBadge.style.display = '';
          } else {
            histBadge.style.display = 'none';
          }
        }
      } else {
        const line = alerts.slice(0, 3).join(' · ') + (alerts.length > 3 ? ` (+${alerts.length - 3})` : '');
        if (!wasAlerting || line !== lastSummary) {
          if (!wasAlerting) triggerCount++;
          wasAlerting = true;
          lastSummary = alerts[0] || line;
          const d = new Date();
          lastTime = [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
        }
        setIcon('alert');
        msg.textContent = line;
        if (showHistory) {
          histBadge.textContent = `×${triggerCount}`;
          histBadge.style.display = '';
        }
      }
    },
  };
}
