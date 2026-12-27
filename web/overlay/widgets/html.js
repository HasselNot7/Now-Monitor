// --- html：自定义 HTML 片段（自由画布） --------------------------------------
// 正文里的 {路径} 只更新绑定的节点，避免重建图片、动画和脚本。
// 动态片段使用独立文档，脚本内的占位符只在构建时替换一次。脚本
// 执行，动态数据走脚本里拿到的 HWOB API：
//   HWOB.get('cpu.usage')            当前原始值（没数据时 null）
//   HWOB.text('cpu.temp')            按注册表格式化（单位/小数）
//   HWOB.onTick(fn)                  每秒回调 fn(hw)
//   HWOB.history('cpu.usage', 60)    最近 N 秒采样数组（每秒补一点）
//   HWOB.root                        本部件的 DOM 根（querySelector 用它，别用 document）
// 注意：脚本是会跑的 —— 别导入来路不明的版式文件。

import { el, dig, meta, txt, TEXT_REF_RX, PSEUDO_REFS, state, sample, tail, HISTORY } from '../core.js';

function makeWidgetApi(host, report) {
  const fns = [];
  // path -> { path, cap, view }：view 身份稳定（脚本拿到的数组引用不变），
  // 每帧从共享采样器取末尾 cap 个同步进来 —— 与旧双轨采样的长度语义一致。
  const series = new Map();
  return {
    root: host,
    onTick(fn) { if (typeof fn === 'function') fns.push(fn); },
    get(path) { return state.HW ? dig(state.HW, path) : null; },
    text(path) { return txt(state.HW ? dig(state.HW, path) : null, meta({ metric: path })); },
    history(path, cap = HISTORY) {
      let s = series.get(path);
      const size = Math.max(2, cap | 0);
      if (!s) {
        s = { path, cap: size, view: tail(sample(path, size), size).slice() };
        series.set(path, s);
      } else if (size > s.cap) s.cap = size;
      return s.view;
    },
    _emit() {
      for (const s of series.values()) {
        const fresh = tail(sample(s.path, s.cap), s.cap);
        s.view.length = 0;
        for (const v of fresh) s.view.push(v);
      }
      for (const fn of fns) {
        try { fn(state.HW); } catch (e) { report(e); }
      }
    },
  };
}

function substituteRefs(src) {
  return src.replace(TEXT_REF_RX, (whole, path, index) => {
    if (Object.hasOwn(PSEUDO_REFS, path)) return PSEUDO_REFS[path]();
    const v = dig(state.HW, path);
    if (v == null) return state.byOut.has(path) ? '--' : whole;
    const value = txt(v, meta({metric:path}));
    return value.endsWith('%') && src[index + whole.length] === '%' ? value.slice(0,-1) : value;
  });
}

// 保留原始模板。读数只写回文本和属性，不把读数当作 HTML 解析。
function bindMarkup(root, bindings) {
  const bind = (source, write) => {
    if (!source.match(TEXT_REF_RX)) return;
    let previous;
    bindings.push(() => {
      const next = substituteRefs(source);
      if (previous !== next) write(next);
      previous = next;
    });
  };
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const current = node;
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement.matches('script,style')) bind(node.data, value => {current.data = value;});
    } else {
      for (const attr of node.attributes) bind(attr.value, value => current.setAttribute(attr.name,value));
    }
  }
}

export function makeHtml(w) {
  const host = el('div', 'free-html');
  if (w.w) host.style.width = w.w + 'px';
  if (w.h) { host.style.height = w.h + 'px'; host.style.overflow = 'hidden'; }
  document.body.appendChild(host);
  const src = w.html || '';
  const bindings = [];
  const refresh = () => bindings.forEach(update => update());
  if (!/<script\b/i.test(src)) {
    host.innerHTML = src;
    bindMarkup(host, bindings);
    return {host, update:refresh};
  }

  // 每个动态部件拥有自己的 window、词法作用域和定时器。清画布移除
  // iframe 时浏览器一并回收它们。同源文档用于兼容受信任的自定义脚本。
  const frame = document.createElement('iframe');
  frame.title = 'HTML 部件';
  frame.style.cssText = 'display:block;border:0;width:100%;height:100%;background:transparent';
  host.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  let failed = false;
  function report(error) {
    if (failed) return;
    failed = true;
    const detail = String(error?.message || error);
    console.warn('HTML 部件脚本错误', detail);
    if (state.PREVIEW) {
      const message = el('div','html-problem');
      message.textContent = '脚本错误 · ' + detail;
      host.appendChild(message);
    }
  }
  win.addEventListener('error', event => {
    if (event.message) { report(event); event.preventDefault(); }
  });
  win.addEventListener('unhandledrejection', event => report(event.reason));
  doc.head.innerHTML = '<style>*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:transparent}canvas{display:block}</style>';
  const root = doc.body;
  const api = makeWidgetApi(root, report);
  win.HWOB = api;
  // 等待主渲染器应用颜色、内边距和几何后再运行脚本。
  let started = false;
  function start() {
    const style = getComputedStyle(host);
    root.style.font = style.font;
    root.style.color = style.color;
    for (const key of style) {
      if (key.startsWith('--')) doc.documentElement.style.setProperty(key, style.getPropertyValue(key));
    }
    root.innerHTML = src;
    bindMarkup(root, bindings);
    refresh();
    for (const old of root.querySelectorAll('script')) {
      const script = doc.createElement('script');
      for (const attr of old.attributes) script.setAttribute(attr.name,attr.value);
      script.textContent = substituteRefs(old.textContent);
      script.onerror = () => report('脚本加载失败');
      old.replaceWith(script);
    }
  }
  return {host, update() {
    if (!started) {
      started = true;
      try { start(); } catch (e) { report(e); }
    } else refresh();
    if (!failed) api._emit();
  }};
}
