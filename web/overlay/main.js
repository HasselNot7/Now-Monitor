// 叠加层运行时入口：boot/tick/render/build、编辑器预览协议
// （hwobs-preview / hwobs-ready / hwobs-rects）。
// 部件工厂在 registry.js，公共设施（状态/取值/样式/采样器）在 core.js。

import { typeset } from './typography.js';
import { REFRESH_MS, state, dig, frameInterval, recordLive, resetSessionStats, updateSimulatedSample, previewSamples, seedThumbnail, probe, applyCanvas, applyStyle, el, text } from './core.js';
import { conditional } from './rules.js';
import { simulate } from './simulation.js';
import { WIDGET_TYPES } from './registry.js';

const urlParams = new URLSearchParams(location.search);
const thumbnail = state.PREVIEW && urlParams.has("thumbnail");
const PROFILE = !state.PREVIEW ? (urlParams.get("profile") || "") : "";

function buildPrompt(p) {
  const line = el('div', 'prompt-line', [
    el('span', 'prompt-user', [text(p.user)]),
    el('span', 'prompt-symbol', [text('>')]),
    el('span', 'prompt-cmd', [text(p.cmd)]),
  ]);
  typeset(line,{type:'prompt',typography:p.typography});
  if (p.size) line.style.fontSize = p.size + 'px';
  if (p.cursor) line.appendChild(el('div', 'cursor'));
  line.dataset.prompt = '1';   // 编辑器拖拽手柄靠它直改这个节点的样式跟手
  document.body.appendChild(line);
}

function build(layout) {
  applyCanvas(layout.canvas);
  const free = layout.canvas && layout.canvas.mode === 'free';
  if (layout.prompt) {
    buildPrompt(layout.prompt);
    if (free) {
      // 自由画布下装饰命令行也是可拖动的部件：写了 x/y 按坐标摆，没写回退内边距
      const pad = layout.canvas.padding || [12, 24];
      const pl = document.body.querySelector('.prompt-line');
      pl.style.left = (Number.isInteger(layout.prompt.x) ? layout.prompt.x : pad[1]) + 'px';
      pl.style.top = (Number.isInteger(layout.prompt.y) ? layout.prompt.y : pad[0]) + 'px';
    }
  }
  state.instances = [];
  (layout.widgets || []).forEach((w, i) => {
    const make = WIDGET_TYPES[w.type];
    if (!make) { console.warn('未知部件类型：' + w.type); return; }
    let inst;
    const before = document.body.lastElementChild;
    try {
      const language = !w.language || w.language === "auto" ? layout.canvas?.language : w.language;
      inst = make(w, language);
      applyStyle(inst.host, w);
      if (w.typography && w.type !== 'ticker') inst.typeset = () => typeset(inst.host,w);
      inst.static = ['frame','panel','divider','image','icon','curve'].includes(w.type);
      inst.hidden = w.visible === false;
    } catch (error) {
      while (document.body.lastElementChild && document.body.lastElementChild !== before)
        document.body.lastElementChild.remove();
      console.error('部件初始化失败', i, error);
      return;
    }
    state.instances.push(inst);
    // 宿主从工厂返回值拿；工厂自己把根节点 append 到 body 末尾，顺序语义不变。
    // cards/chips/text 没写 w 时从 x 拉到右缘（通栏，和流式的观感衔接）；
    // margin_top 已折算进 y，这里清零避免双重偏移。
    // data-wi = 部件在数组里的下标，编辑器靠它直接改宿主样式做拖拽跟手。
    const host = inst.host;
    // 统一 Node 公共字段：visible=false 整个不画；rotation 绕部件中心旋转。
    // 每次预览推送都全量重建，不会残留上一份的变换。
    if (w.visible === false) host.style.display = 'none';
    if (Number.isFinite(w.rotation) && w.rotation) {
      host.style.transformOrigin = 'center';
      host.style.transform = `rotate(${w.rotation}deg)`;
    }
    if (free) {
      host.dataset.wi = String(i);
      host.style.left = (w.x || 0) + 'px';
      host.style.top = (w.y || 0) + 'px';
      // 方向型部件的短边由线粗决定，圆形部件的外框与 size 同步。
      const line = w.type === 'divider';
      const flexMinH = [
        'meter', 'ticker', 'alertbar', 'multispark', 'trend', 'frame',
        'clock', 'range', 'cards', 'chips', 'text', 'stat', 'value', 'badge',
        'light', 'table', 'disks', 'timer',
      ];
      if (w.w && !(line && w.vertical) && !['gauge','dynicon','icon'].includes(w.type))
        host.style.width = w.w + 'px';
      if (w.h && !(line && !w.vertical) && !(w.type === 'progress' && w.orientation !== 'v')) {
        if (flexMinH.includes(w.type)) host.style.minHeight = w.h + 'px';
        else host.style.height = w.h + 'px';
      }
      if (!w.w && (w.type === 'cards' || w.type === 'chips' || w.type === 'text' || w.type === 'table')) {
        host.style.right = '0px';
      }
      host.style.marginTop = '0px';
    }
    inst.condition = conditional(host,w);
  });
  document.body.appendChild(probe);
  if (state.PREVIEW && !thumbnail) watchRects();
}

/** 编辑器协议：每次 build 完，把各部件渲染后的真实几何回报给管理页。
 * 编辑器在 iframe 上叠手柄，手柄位置以此为准 —— 不再靠估算。
 * 装饰命令行也一并回报：编辑器拿它当吸附目标，部件好对齐它的首部。 */
function reportRects() {
  const rects = [];
  for (const h of document.body.querySelectorAll('[data-wi]')) {
    // 隐藏件（visible=false）量出来是 0×0，报 null 让编辑器直接不画手柄盒
    rects[+h.dataset.wi] = h.style.display === 'none' ? null : {
      x: h.offsetLeft, y: h.offsetTop, w: h.offsetWidth, h: h.offsetHeight,
    };
  }
  const pl = document.body.querySelector('.prompt-line');
  const prompt = pl
    ? { x: pl.offsetLeft, y: pl.offsetTop, w: pl.offsetWidth, h: pl.offsetHeight }
    : null;
  parent.postMessage({ type: 'hwobs-rects', rects, prompt }, location.origin);
}

/* build 那一刻几何还没定型：网络字体到位后字宽字高会变、实时数据让
   文字变长变短、chips 换行改行数 —— 宿主节点尺寸一变，编辑器的手柄盒
   就跟内容错位。用 ResizeObserver 盯住所有宿主，尺寸一变就补报一次；
   rAF 合帧，一帧内多次变化只报一条。只挪位置不改尺寸不会触发（拖动
   中宿主只改 left/top，正好不打扰编辑器的手柄）。 */
let rectRO = null, rectRAF = 0;
function reportRectsSoon() {
  if (rectRAF) return;
  rectRAF = requestAnimationFrame(() => { rectRAF = 0; reportRects(); });
}
function watchRects() {
  if (!rectRO) rectRO = new ResizeObserver(reportRectsSoon);
  rectRO.disconnect();
  document.body.querySelectorAll('[data-wi], .prompt-line').forEach(h => rectRO.observe(h));
  reportRectsSoon();
}
if (state.PREVIEW && !thumbnail) document.fonts.ready.then(reportRectsSoon);

let animation = 0, previousFrame = 0;
function animate(now) {
  animation = 0;
  if (!state.fps) return;
  if (now - previousFrame < frameInterval()) {
    animation = requestAnimationFrame(animate);
    return;
  }
  previousFrame = now;
  let active = false;
  for (const inst of state.instances) {
    if (!inst.moving || inst.broken) continue;
    try {
      inst.moving = inst.paint(now);
      active ||= inst.moving;
    } catch (error) {
      inst.broken = true;
      console.error('仪表动画失败', error);
    }
  }
  if (active) animation = requestAnimationFrame(animate);
}

let animatePreview = false, previewTimer, diagnosticFrame;
function previewDiagnostics() {
  if (!state.PREVIEW || thumbnail || diagnosticFrame) return;
  diagnosticFrame=requestAnimationFrame(()=>{
    diagnosticFrame=0;
    const clipped=[];
    for (const {host,hidden} of state.instances) {
      if(hidden || host.style.visibility==='hidden' || !host.hasAttribute('data-wi') ||
         host.classList.contains('instrument-ticker')) continue;
      if(host.offsetTop+host.offsetHeight>document.body.offsetHeight+1 ||
         host.offsetLeft+host.offsetWidth>document.body.offsetWidth+1 ||
         host.scrollWidth-host.clientWidth>3 || host.scrollHeight-host.clientHeight>3)
        clipped.push(+host.dataset.wi+1);
    }
    parent.postMessage({type:'hwobs-diagnostics',clipped},location.origin);
  });
}
function render() {
  previewDiagnostics();
  document.body.classList.toggle('offline', !state.HW);
  document.body.classList.toggle('degraded', !!(state.HW && state.HW.degraded));
  // P2b：一个部件抛错不许带走整张叠加层。update() 里的配置性崩溃（拿 undefined 去
  // dig() 就是 path.split 抛）每秒都会复现，所以崩过就**停用该件**（下一次 build 重建
  // 它：预览推草稿会重建，OBS 侧重新载入场景即可），日志只打一次不刷屏。
  // 刻意不给坏件加 .err 视觉态：观感契约的四个状态色（灰=缺数据 黄=名字 绿=正常
  // 红=告警）已满，不为此发明第五态 —— 坏件停在最后一次画面上，配置问题由 layout-check 报。
  for (const inst of state.instances) {
    if (inst.broken || inst.hidden) continue;
    try {
      const changed = inst.condition?.();
      if (inst.host.style.visibility === 'hidden') { inst.moving = false; continue; }
      if (!changed && inst.static && inst.drawn) continue;
      inst.moving = !!inst.update() && !!inst.paint;
      inst.typeset?.();
      inst.afterTypeset?.();
      inst.drawn = true;
      if (inst.moving && !animation && state.fps && (!thumbnail || animatePreview))
        animation = requestAnimationFrame(animate);
    }
    catch (e) {
      inst.broken = true;
      console.error('部件 update 抛错，已停用该件（其余件继续更新）：', e);
    }
  }
}

function clearDom() {
  cancelAnimationFrame(animation);
  animation = 0;
  // body 里静态的只有壳页面的 <script> 标签，其余都是 build 出来的节点
  for (const n of Array.from(document.body.children)) {
    if (n.tagName === 'SCRIPT') continue;
    n.remove();
  }
  state.instances = [];
}

function acceptPreview(layout) {
  state.pendingPreview = layout;
  if (!state.booted) return;
  const prevMs = state.refreshMs;
  clearDom();
  build(layout);
  render();
  // 预览中把采样间隔改短时立即重排下一次 tick，不必干等旧的长间隔
  if (state.refreshMs < prevMs && tickTimer) {
    clearTimeout(tickTimer);
    tickTimer = setTimeout(tick, Math.max(100, state.refreshMs));
  }
}

// G2 预览网格：编辑器推 {on, step, scale} —— step 是画布像素步长（吸附同源值），
// scale 是编辑器缩放系数。线宽按 1/scale 补偿：iframe 整体被 transform: scale 放大，
// 1 画布像素 = scale 屏幕像素，线要画 1/scale 画布像素才在任何缩放档恒为 1 屏幕像素。
// 只活在 preview 消息通道里 —— OBS 模式（不带 ?preview=1）永不执行。
function applyGrid(g) {
  const on = !!(g.on && g.step > 0);
  document.body.classList.toggle('grid-on', on);
  if (!on) return;
  const k = Math.max(0.05, Math.min(4, +g.scale || 1));
  const s = document.documentElement.style;
  s.setProperty('--grid-step', g.step + 'px');
  s.setProperty('--grid-lw', (1 / k).toFixed(3) + 'px');
}

if (state.PREVIEW) {
  // 开发和生产均使用同源 iframe。
  window.addEventListener('message', e => {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    const d = e.data;
    if (thumbnail) {
      if (d?.type !== 'hwobs-thumbnail' || !d.layout?.canvas || !Array.isArray(d.layout.widgets)) return;
      // 不执行自定义 HTML，也不请求模板中的图片。卡片只使用本地示例数据。
      const widgets = d.layout.widgets.map(w => {
        if (w.type !== 'html' && w.type !== 'image') return w;
        return {type:'text', x:w.x, y:w.y, size:14, w:w.w, visible:w.visible,
                text:w.type === 'html' ? '[ HTML ]' : '[ 图片 ]'};
      });
      state.byOut = new Map(d.metrics.filter(m => m.out).map(m=>[m.out,m]));
      state.THEME_TABLE = d.themes;
      clearInterval(previewTimer);
      animatePreview = !!d.animate;
      state.HW = d.example;
      previewSamples(true);
      seedThumbnail(d.history);
      clearDom();
      build({...d.layout, widgets});
      render();
      if (animatePreview) {
        previewTimer = setInterval(()=>{
          state.tickSeq++;
          state.HW = simulate(d.example,{mode:"game",values:{}},state.tickSeq);
          render();
        },1000);
      }
      return;
    }
    if (!d || d.type !== 'hwobs-preview') return;
    if (d.themes && typeof d.themes === 'object') state.THEME_TABLE = d.themes;
    if (d.resetPeaks) { resetSessionStats(); if (state.booted) render(); }
    // 网格参数与版式解耦：缩放/开关网格只推 grid-only 消息，不触发整画布重建
    if (d.grid) applyGrid(d.grid);
    let changed = false;
    if ('simulation' in d && JSON.stringify(d.simulation) !== JSON.stringify(simulation)) {
      const reset = simulation?.mode !== d.simulation?.mode;
      simulation = d.simulation;
      usePreviewFrame(reset);
      if (!reset) updateSimulatedSample();
      changed = true;
    }
    if (d.layout) acceptPreview(d.layout);
    else if (changed && state.booted) render();
  });
  if (thumbnail) parent.postMessage({ type: 'hwobs-thumb-ready' }, location.origin);
}

async function getJSON(url) {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 5000);
  try {
    const r = await fetch(url, { cache: 'no-store', signal: abort.signal });
    if (!r.ok) throw new Error(url + ' -> ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timeout);
  }
}

let simulation = null, liveFrame = null;
function usePreviewFrame(reset) {
  if (reset) previewSamples(!!simulation);
  state.HW = simulation ? simulate(liveFrame, simulation, state.tickSeq) : liveFrame;
  if (reset && simulation && state.byOut.size) {
    const history = Object.create(null);
    for (const [path] of state.byOut) history[path] = [];
    for (let i = 59; i >= 0; i--) {
      const frame = simulate(null, simulation, state.tickSeq-i);
      for (const path of state.byOut.keys()) history[path].push(dig(frame,path));
    }
    seedThumbnail(history);
  }
}

let runtime = null;
async function syncLayout() {
  const frame = state.HW;
  if (runtime && !PROFILE && (!frame || (frame.metrics_revision === runtime.metrics_revision &&
      (state.PREVIEW || frame.layout_revision === runtime.layout_revision)))) return;
  if (runtime && PROFILE && frame && frame.metrics_revision === runtime.metrics_revision) return;

  // 一个响应内读取版式、指标、版本。拉取失败保留上一版，下一帧重试。
  const qs = state.PREVIEW ? '?preview=1' : (PROFILE ? '?profile=' + encodeURIComponent(PROFILE) : '');
  const next = await getJSON('/api/runtime' + qs);
  if (runtime && runtime.metrics_revision === next.metrics_revision &&
      (state.PREVIEW || runtime.layout_revision === next.layout_revision)) return;
  const layout = state.PREVIEW ? state.pendingPreview : next.layout;
  if (!state.PREVIEW && (!layout?.canvas || !Array.isArray(layout.widgets)))
    throw new Error('发布版式格式不正确');
  state.byOut = new Map(next.metrics.filter(m => m.out).map(m => [m.out, m]));
  state.THEME_TABLE = next.themes;
  if (simulation) usePreviewFrame(true);
  if (layout) {
    clearDom();
    build(layout);
  }
  runtime = next;
  if (!state.booted && state.PREVIEW)
    parent.postMessage({ type: 'hwobs-ready' }, location.origin);
  state.booted = true;
}

let tickTimer = 0;
let sse = null;
let sseReady = false;

async function handleFrame(frame) {
  state.HW = frame;
  liveFrame = frame;
  try { await syncLayout(); }
  catch (err) { console.warn('无法更新版式，将重试', err); }
  state.tickSeq++;  // 编辑器重绘不会伪造新的历史采样。
  // 编辑期间保留最近五分钟的读数，切换模板、改采样窗口时无需从头等。
  if (state.PREVIEW) {
    recordLive(liveFrame);
    usePreviewFrame(false);
  }
  render();
}

async function tick() {
  tickTimer = 0;
  const start = performance.now();
  try {
    let frame = null;
    try { frame = await getJSON('/hw.json'); }
    catch { frame = null; }
    await handleFrame(frame);
  } finally {
    if (!sseReady) {
      const interval = state.refreshMs || REFRESH_MS;
      tickTimer = setTimeout(tick, Math.max(100, interval - (performance.now() - start)));
    }
  }
}

function connectStream() {
  if (typeof EventSource === 'undefined') { tick(); return; }
  try {
    sse = new EventSource('/api/stream');
    sse.onmessage = e => {
      sseReady = true;
      if (tickTimer) { clearTimeout(tickTimer); tickTimer = 0; }
      try {
        void handleFrame(JSON.parse(e.data));
      } catch (err) {
        console.warn('SSE 帧解析失败', err);
      }
    };
    sse.onerror = () => {
      // 断线时无缝回退 HTTP 轮询，EventSource 自身会自动重连
      sseReady = false;
      if (!tickTimer) tickTimer = setTimeout(tick, Math.max(500, state.refreshMs || REFRESH_MS));
    };
  } catch {
    tick();
  }
}

if (!thumbnail) connectStream();
