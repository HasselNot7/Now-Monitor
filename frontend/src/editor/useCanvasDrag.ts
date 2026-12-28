import type React from "react";
import { useEffect, useRef } from "react";
import type {
  DynIconWidget, FreePos, GaugeWidget, HtmlWidget, NodeBase, OverlayConfig,
  ProgressWidget, WidgetsMeta,
} from "../types";
import { computeSpacingGuides, resizeTo, snapAxis } from "./geometry";
import type { DragState, Rect, SpacingGuide } from "./geometry";
import { selTargetsAt } from "./groupTree";
import { geomOf, heightEditable, stretchable } from "./widgetRegistry";

/** 画布指针交互引擎：单/多选拖动 + 吸附/网格 + 八向缩放 + 旋转 + 抓手平移 + 橡皮筋框选。
 * 拖动过程直改宿主节点与手柄盒 DOM，零 React 重渲染；松手一次入历史并提交草稿。 */
export function useCanvasDrag({
  draft,
  draftRef,
  metaRef,
  rects,
  rectsRef,
  promptRect,
  promptRef,
  multi,
  multiRef,
  scaleRef,
  snapRef,
  gridRef,
  gridStepRef,
  spaceRef,
  grpEnteredRef,
  wrapRef,
  canvasBoxRef,
  frameRef,
  pendingRectsRef,
  setRects,
  setPromptRect,
  setSelected,
  setMulti,
  setSelPrompt,
  setDraft,
  pushHistory,
  onChange,
}: {
  draft: OverlayConfig | null;
  draftRef: React.RefObject<OverlayConfig | null>;
  metaRef: React.RefObject<WidgetsMeta | null>;
  rects: (Rect | null)[];
  rectsRef: React.RefObject<(Rect | null)[]>;
  promptRect: Rect | null;
  promptRef: React.RefObject<Rect | null>;
  multi: number[];
  multiRef: React.RefObject<number[]>;
  scaleRef: React.RefObject<number>;
  snapRef: React.RefObject<boolean>;
  gridRef: React.RefObject<boolean>;
  gridStepRef: React.RefObject<number>;
  spaceRef: React.RefObject<boolean>;
  grpEnteredRef: React.RefObject<string>;
  wrapRef: React.RefObject<HTMLDivElement | null>;
  canvasBoxRef: React.RefObject<HTMLDivElement | null>;
  frameRef: React.RefObject<HTMLIFrameElement | null>;
  pendingRectsRef: React.MutableRefObject<{ rects: (Rect | null)[]; prompt: Rect | null } | null>;
  setRects: React.Dispatch<React.SetStateAction<(Rect | null)[]>>;
  setPromptRect: React.Dispatch<React.SetStateAction<Rect | null>>;
  setSelected: React.Dispatch<React.SetStateAction<number | null>>;
  setMulti: React.Dispatch<React.SetStateAction<number[]>>;
  setSelPrompt: React.Dispatch<React.SetStateAction<boolean>>;
  setDraft: React.Dispatch<React.SetStateAction<OverlayConfig | null>>;
  pushHistory: () => void;
  onChange: () => void;
}) {
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<{ x: number; y: number; sl: number; st: number } | null>(null);
  const bandStartRef = useRef<{ x: number; y: number } | null>(null);
  const boxRefs = useRef(new Map<number, HTMLDivElement>());
  const promptBoxRef = useRef<HTMLDivElement>(null);
  const multiBoxRef = useRef<HTMLDivElement>(null);
  const vgRef = useRef<HTMLDivElement>(null);
  const hgRef = useRef<HTMLDivElement>(null);
  const spaceGuideRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);

  const renderSpaceGuides = (guides: SpacingGuide[], scale: number) => {
    const el = spaceGuideRef.current;
    if (!el) return;
    if (!guides.length) { el.replaceChildren(); return; }
    const frag = document.createDocumentFragment();
    for (const g of guides) {
      const line = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = String(g.dist);
      if (g.axis === "h") {
        const len = Math.max(1, (g.x2 - g.x1) * scale);
        line.className = "space-guide space-guide-h";
        line.style.left = g.x1 * scale + "px";
        line.style.top = g.y1 * scale + "px";
        line.style.width = len + "px";
      } else {
        const len = Math.max(1, (g.y2 - g.y1) * scale);
        line.className = "space-guide space-guide-v";
        line.style.left = g.x1 * scale + "px";
        line.style.top = g.y1 * scale + "px";
        line.style.height = len + "px";
      }
      line.appendChild(label);
      frag.appendChild(line);
    }
    el.replaceChildren(frag);
  };

  const startPan = (e: React.MouseEvent) => {
    const el = wrapRef.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    panRef.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
    el.style.cursor = "grabbing";
  };

  const startBand = (x: number, y: number) => {
    bandStartRef.current = { x, y };
  };

  const onDown = (e: React.MouseEvent, i: number, mode: "move" | "resize" | "rotate", handle?: string) => {
    e.stopPropagation();
    if (!draft) return;
    if (e.button === 1 || spaceRef.current) { startPan(e); return; }
    if (e.button !== 0) return;
    setSelPrompt(false);
    let targets: number[];
    if (mode === "move" && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      targets = multiRef.current.includes(i)
        ? multiRef.current.filter(j => j !== i)
        : [...multiRef.current, i];
      setMulti(targets);
      if (!targets.includes(i)) { setSelected(targets[targets.length - 1] ?? null); return; }
    } else if (mode === "move" && multiRef.current.includes(i)) {
      targets = multiRef.current;
    } else {
      targets = mode === "move" ? selTargetsAt(draft.widgets, i, grpEnteredRef.current) : [i];
      setMulti(targets);
    }
    setSelected(i);
    if ((draft.widgets[i] as NodeBase).locked) return;
    const w = draft.widgets[i] as FreePos;
    const r = rects[i];
    const origins: Record<number, { x: number; y: number }> = {};
    for (const j of targets) {
      const wj = draft.widgets[j] as FreePos;
      origins[j] = { x: wj.x ?? rects[j]?.x ?? 0, y: wj.y ?? rects[j]?.y ?? 0 };
    }
    const ox = w.x ?? r?.x ?? 0, oy = w.y ?? r?.y ?? 0;
    const ow = r?.w ?? w.w ?? 300, oh = r?.h ?? 24;
    let ang0 = 0;
    if (mode === "rotate") {
      const box = canvasBoxRef.current;
      if (box) {
        const br = box.getBoundingClientRect();
        ang0 = Math.atan2(
          (e.clientY - br.top) / (scaleRef.current || 1) - (oy + oh / 2),
          (e.clientX - br.left) / (scaleRef.current || 1) - (ox + ow / 2),
        );
      }
    }
    const rot0 = (draft.widgets[i] as NodeBase).rotation ?? 0;
    dragRef.current = {
      target: "widget", i, mode, handle,
      targets: mode === "move" ? targets : [i],
      origins, npos: {},
      sx: e.clientX, sy: e.clientY,
      ox, oy, ow, oh,
      stretch: mode === "move" && stretchable(draft.widgets[i].type, metaRef.current) && w.w === undefined,
      cx: ox + ow / 2, cy: oy + oh / 2,
      rot0, ang0, nrot: rot0,
    };
  };

  const onPromptDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    const d = draft;
    if (!d?.prompt || !promptRect) return;
    if (e.button === 1 || spaceRef.current) { startPan(e); return; }
    if (e.button !== 0) return;
    setSelected(null);
    setMulti([]);
    setSelPrompt(true);
    const pad = d.canvas.padding || [12, 24];
    dragRef.current = {
      target: "prompt", i: -1, mode: "move",
      sx: e.clientX, sy: e.clientY,
      ox: d.prompt.x ?? pad[1], oy: d.prompt.y ?? pad[0],
      ow: promptRect.w, oh: promptRect.h,
      stretch: false,
    };
  };

  const onGroupResizeDown = (e: React.MouseEvent, handle: string) => {
    e.stopPropagation();
    if (!draft || e.button !== 0 || spaceRef.current || multi.some(i => draft.widgets[i]?.locked)) return;
    const rs = multi.map(i => ({ i, r: rects[i] })).filter(m => m.r);
    if (rs.length < 2) return;
    const x1 = Math.min(...rs.map(m => m.r!.x));
    const y1 = Math.min(...rs.map(m => m.r!.y));
    const x2 = Math.max(...rs.map(m => m.r!.x + m.r!.w));
    const y2 = Math.max(...rs.map(m => m.r!.y + m.r!.h));
    setSelPrompt(false);
    dragRef.current = {
      target: "widget", i: rs[rs.length - 1].i, mode: "resize", handle,
      targets: multi, npos: {},
      sx: e.clientX, sy: e.clientY,
      ox: x1, oy: y1, ow: x2 - x1, oh: y2 - y1,
      stretch: false,
      gbox: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
      gmembers: rs.map(m => ({ i: m.i, x: m.r!.x, y: m.r!.y, w: m.r!.w, h: m.r!.h })),
    };
  };

  // 平移
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const p = panRef.current, el = wrapRef.current;
      if (!p || !el) return;
      el.scrollLeft = p.sl - (e.clientX - p.x);
      el.scrollTop = p.st - (e.clientY - p.y);
    };
    const up = () => {
      if (!panRef.current) return;
      panRef.current = null;
      if (wrapRef.current) wrapRef.current.style.cursor = "";
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [wrapRef]);

  // 框选
  useEffect(() => {
    const move = (e: MouseEvent) => {
      const s = bandStartRef.current;
      const band = bandRef.current;
      if (!s || !band) return;
      const x1 = Math.min(s.x, e.clientX), y1 = Math.min(s.y, e.clientY);
      const x2 = Math.max(s.x, e.clientX), y2 = Math.max(s.y, e.clientY);
      band.style.display = "block";
      band.style.left = x1 + "px";
      band.style.top = y1 + "px";
      band.style.width = x2 - x1 + "px";
      band.style.height = y2 - y1 + "px";
    };
    const up = (e: MouseEvent) => {
      const s = bandStartRef.current;
      bandStartRef.current = null;
      const band = bandRef.current;
      if (!s || !band) return;
      band.style.display = "none";
      const x2 = Math.max(s.x, e.clientX), y2 = Math.max(s.y, e.clientY);
      const x1 = Math.min(s.x, e.clientX), y1 = Math.min(s.y, e.clientY);
      if (x2 - x1 < 4 || y2 - y1 < 4) return;
      const box = canvasBoxRef.current;
      const scale = scaleRef.current || 1;
      if (!box) return;
      const br = box.getBoundingClientRect();
      const cx1 = (x1 - br.left) / scale, cy1 = (y1 - br.top) / scale;
      const cx2 = (x2 - br.left) / scale, cy2 = (y2 - br.top) / scale;
      const hits: number[] = [];
      rectsRef.current.forEach((r, i) => {
        if (r && !(draftRef.current?.widgets[i] as NodeBase)?.locked
          && r.x < cx2 && r.x + r.w > cx1 && r.y < cy2 && r.y + r.h > cy1) hits.push(i);
      });
      setMulti(hits);
      setSelected(hits.length ? hits[hits.length - 1] : null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [canvasBoxRef, draftRef, rectsRef, scaleRef, setMulti, setSelected]);

  // 拖动 / 缩放 / 旋转主循环
  const commitRef = useRef({ pushHistory, onChange });
  commitRef.current = { pushHistory, onChange };

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = dragRef.current;
      const cur = draftRef.current;
      if (!d || !cur) return;
      const scale = scaleRef.current;
      const dx = Math.round((e.clientX - d.sx) / scale);
      const dy = Math.round((e.clientY - d.sy) / scale);
      const W = cur.canvas.w, H = cur.canvas.h;
      const t = cur.widgets[d.i]?.type;

      if (d.mode === "rotate") {
        const box = canvasBoxRef.current;
        if (!box) return;
        const br = box.getBoundingClientRect();
        const px = (e.clientX - br.left) / scale, py = (e.clientY - br.top) / scale;
        let deg = (d.rot0 ?? 0)
          + (Math.atan2(py - (d.cy ?? 0), px - (d.cx ?? 0)) - (d.ang0 ?? 0)) * 180 / Math.PI;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        deg = Math.round(((deg % 360) + 540) % 360 - 180);
        d.nrot = deg;
        const tf = `rotate(${deg}deg)`;
        const host = frameRef.current?.contentDocument?.querySelector(
          `[data-wi="${d.i}"]`) as HTMLElement | null;
        if (host) { host.style.transformOrigin = "center"; host.style.transform = tf; }
        const node = boxRefs.current.get(d.i);
        if (node) { node.style.transformOrigin = "center"; node.style.transform = tf; }
        const badge = dimRef.current;
        if (badge) {
          const r = rectsRef.current[d.i];
          badge.style.display = "block";
          badge.style.left = ((r ? r.x + r.w / 2 : d.cx ?? 0)) * scale + "px";
          badge.style.top = ((r ? r.y : d.oy) - 26) * scale + "px";
          badge.textContent = `${deg}°`;
        }
        return;
      }

      if (d.mode === "resize") {
        const badge = dimRef.current;
        if (d.gbox && d.gmembers) {
          const g = resizeTo(d, dx, dy, e, true, false);
          let snX: number | null = null;
          let snY: number | null = null;
          if (snapRef.current) {
            const xs = [0, W], ys = [0, H];
            const rs = rectsRef.current;
            for (let j = 0; j < cur.widgets.length; j++) {
              if (d.targets?.includes(j)) continue;
              const r = rs[j];
              if (!r) continue;
              xs.push(r.x, r.x + r.w, Math.round(r.x + r.w / 2));
              ys.push(r.y, r.y + r.h, Math.round(r.y + r.h / 2));
            }
            const bx = snapAxis([g.nx + g.nw], xs, scale);
            if (bx) { g.nw = Math.max(40, g.nw + bx.adj); snX = bx.t; }
            const by = snapAxis([g.ny + g.nh], ys, scale);
            if (by) { g.nh = Math.max(20, g.nh + by.adj); snY = by.t; }
          }
          d.gnx = g.nx; d.gny = g.ny; d.gnw = g.nw; d.gnh = g.nh;
          const fx = g.nw / d.gbox.w, fy = g.nh / d.gbox.h;
          for (const m of d.gmembers) {
            const mx = g.nx + (m.x - d.gbox.x) * fx;
            const my = g.ny + (m.y - d.gbox.y) * fy;
            const member = cur.widgets[m.i];
            const line = member.type === "divider";
            const mw = line && member.vertical ? m.w : Math.max(1, Math.round(m.w * fx));
            const mh = line && !member.vertical ? m.h : Math.max(1, Math.round(m.h * fy));
            const mhe = heightEditable(member.type, metaRef.current);
            const jhost = frameRef.current?.contentDocument?.querySelector(
              `[data-wi="${m.i}"]`) as HTMLElement | null;
            if (jhost) {
              jhost.style.left = mx + "px";
              jhost.style.top = my + "px";
              jhost.style.right = "";
              jhost.style.width = mw + "px";
              if (mhe) jhost.style.height = mh + "px";
            }
            const jnode = boxRefs.current.get(m.i);
            if (jnode) {
              jnode.style.left = mx * scale + "px";
              jnode.style.top = my * scale + "px";
              jnode.style.width = mw * scale + "px";
              if (mhe) jnode.style.height = mh * scale + "px";
            }
          }
          const mbox = multiBoxRef.current;
          if (mbox) {
            mbox.style.left = g.nx * scale + "px";
            mbox.style.top = g.ny * scale + "px";
            mbox.style.width = g.nw * scale + "px";
            mbox.style.height = g.nh * scale + "px";
          }
          const vg = vgRef.current, hg = hgRef.current;
          if (vg) { if (snX != null) { vg.style.display = "block"; vg.style.left = snX * scale + "px"; } else vg.style.display = "none"; }
          if (hg) { if (snY != null) { hg.style.display = "block"; hg.style.top = snY * scale + "px"; } else hg.style.display = "none"; }
          if (badge) {
            badge.style.display = "block";
            badge.style.left = (g.nx + g.nw / 2) * scale + "px";
            badge.style.top = (g.ny - 22) * scale + "px";
            badge.textContent = `${Math.round(g.nw)} × ${Math.round(g.nh)}`;
          }
          return;
        }
        const he = !!t && heightEditable(t, metaRef.current);
        const gauge = t === "gauge";
        const g = resizeTo(d, dx, dy, e, he, gauge);
        let nx = g.nx, ny = g.ny, nw = g.nw, nh = g.nh;
        let snX: number | null = null;
        let snY: number | null = null;
        if (snapRef.current) {
          const xs = [0, W], ys = [0, H];
          const rs = rectsRef.current;
          for (let j = 0; j < cur.widgets.length; j++) {
            if (j === d.i) continue;
            const r = rs[j];
            if (!r) continue;
            xs.push(r.x, r.x + r.w, Math.round(r.x + r.w / 2));
            ys.push(r.y, r.y + r.h, Math.round(r.y + r.h / 2));
          }
          const pr = promptRef.current;
          if (pr) {
            xs.push(pr.x, pr.x + pr.w, Math.round(pr.x + pr.w / 2));
            ys.push(pr.y, pr.y + pr.h, Math.round(pr.y + pr.h / 2));
          }
          const hnd = d.handle ?? "se";
          if (/[we]/.test(hnd)) {
            const west = hnd.includes("w");
            const bx = snapAxis([west ? nx : nx + nw], xs, scale);
            const width = nw + (west ? -1 : 1) * (bx?.adj ?? 0);
            if (bx && width >= (gauge ? 48 : 1) && (!gauge || width <= 600)) {
              if (west) nx += bx.adj;
              nw = width; snX = bx.t;
              if (gauge) {
                const height = Math.round(d.oh * nw / d.ow);
                if (hnd.includes("n")) ny += nh - height;
                nh = height;
              }
            }
          }
          if (he && /[ns]/.test(hnd)) {
            const north = hnd.includes("n");
            const by = snapAxis([north ? ny : ny + nh], ys, scale);
            const height = nh + (north ? -1 : 1) * (by?.adj ?? 0);
            if (by && height >= 1) {
              if (north) ny += by.adj;
              nh = height; snY = by.t;
            }
          }
        }
        d.nx = nx; d.ny = ny; d.nw = nw; d.nh = nh;
        const host = frameRef.current?.contentDocument?.querySelector(
          `[data-wi="${d.i}"]`) as HTMLElement | null;
        if (host) {
          host.style.left = nx + "px";
          host.style.top = ny + "px";
          host.style.right = "";
          host.style.width = nw + "px";
          if (he) {
            host.style.height = nh + "px";
            const widget = cur.widgets[d.i];
            if (widget.type === "progress" && widget.orientation !== "v") {
              const track = host.querySelector<HTMLElement>(".progress-track");
              if (track) track.style.height = nh + "px";
            }
          }
        }
        const node = boxRefs.current.get(d.i);
        if (node) {
          node.style.left = nx * scale + "px";
          node.style.top = ny * scale + "px";
          node.style.width = nw * scale + "px";
          if (he) node.style.height = nh * scale + "px";
        }
        const vg = vgRef.current, hg = hgRef.current;
        if (vg) { if (snX != null) { vg.style.display = "block"; vg.style.left = snX * scale + "px"; } else vg.style.display = "none"; }
        if (hg) { if (snY != null) { hg.style.display = "block"; hg.style.top = snY * scale + "px"; } else hg.style.display = "none"; }
        if (badge) {
          badge.style.display = "block";
          badge.style.left = (nx + nw / 2) * scale + "px";
          badge.style.top = (ny - 22) * scale + "px";
          badge.textContent = `${Math.round(nw)} × ${Math.round(nh)}`;
        }
        return;
      }

      const fx = Math.max(0, Math.min(d.ox + dx, W - 24));
      const fy = Math.max(0, Math.min(d.oy + dy, H - 8));
      let nx = fx, ny = fy;
      let snX: number | null = null;
      let snY: number | null = null;
      if (snapRef.current) {
        const xs = [0, W], ys = [0, H];
        const rs = rectsRef.current;
        for (let j = 0; j < cur.widgets.length; j++) {
          if (j === d.i) continue;
          const r = rs[j];
          if (!r) continue;
          xs.push(r.x, r.x + r.w, Math.round(r.x + r.w / 2));
          ys.push(r.y, r.y + r.h, Math.round(r.y + r.h / 2));
        }
        const pr = d.target === "widget" ? promptRef.current : null;
        if (pr) {
          xs.push(pr.x, pr.x + pr.w, Math.round(pr.x + pr.w / 2));
          ys.push(pr.y, pr.y + pr.h, Math.round(pr.y + pr.h / 2));
        }
        const bw = d.stretch ? W - nx : d.ow;
        const xCands = d.stretch
          ? [nx, Math.round(nx + bw / 2)]
          : [nx, nx + bw, Math.round(nx + bw / 2)];
        const bx = snapAxis(xCands, xs, scale);
        if (bx) { nx = Math.max(0, Math.min(nx + bx.adj, W - 24)); snX = bx.t; }
        const by = snapAxis([ny, ny + d.oh, Math.round(ny + d.oh / 2)], ys, scale);
        if (by) { ny = Math.max(0, Math.min(ny + by.adj, H - 8)); snY = by.t; }
      }
      if (gridRef.current) {
        const gs = gridStepRef.current;
        const gx = Math.round(nx / gs) * gs;
        const gy = Math.round(ny / gs) * gs;
        if (snX == null && gx !== nx) nx = Math.max(0, Math.min(gx, W - 24));
        if (snY == null && gy !== ny) ny = Math.max(0, Math.min(gy, H - 8));
      }
      d.nx = nx; d.ny = ny; d.nw = d.ow; d.nh = d.oh;
      if (d.target === "widget" && d.targets && d.targets.length > 1) {
        const ddx = nx - d.ox, ddy = ny - d.oy;
        for (const j of d.targets) {
          if (j === d.i) continue;
          if ((cur.widgets[j] as NodeBase)?.locked) continue;
          const o = d.origins?.[j];
          if (!o) continue;
          const jx = Math.max(0, Math.min(o.x + ddx, W - 24));
          const jy = Math.max(0, Math.min(o.y + ddy, H - 8));
          d.npos = d.npos || {};
          d.npos[j] = { x: jx, y: jy };
          const jhost = frameRef.current?.contentDocument?.querySelector(
            `[data-wi="${j}"]`) as HTMLElement | null;
          if (jhost) { jhost.style.left = jx + "px"; jhost.style.top = jy + "px"; }
          const jnode = boxRefs.current.get(j);
          if (jnode) { jnode.style.left = jx * scale + "px"; jnode.style.top = jy * scale + "px"; }
        }
      }
      const host = frameRef.current?.contentDocument?.querySelector(
        d.target === "prompt" ? "[data-prompt]" : `[data-wi="${d.i}"]`,
      ) as HTMLElement | null;
      if (host) {
        host.style.left = fx + "px";
        host.style.top = fy + "px";
      }
      const node = d.target === "prompt" ? promptBoxRef.current : boxRefs.current.get(d.i);
      if (node) {
        node.style.left = fx * scale + "px";
        node.style.top = fy * scale + "px";
        node.style.width = (d.stretch ? W - nx : d.ow) * scale + "px";
      }
      const vg = vgRef.current, hg = hgRef.current;
      if (vg) {
        if (snX != null) { vg.style.display = "block"; vg.style.left = snX * scale + "px"; }
        else vg.style.display = "none";
      }
      if (hg) {
        if (snY != null) { hg.style.display = "block"; hg.style.top = snY * scale + "px"; }
        else hg.style.display = "none";
      }
      if (d.target === "widget") {
        const skip = new Set(d.targets && d.targets.length > 1 ? d.targets : [d.i]);
        const others: Rect[] = [];
        const rs = rectsRef.current;
        for (let j = 0; j < cur.widgets.length; j++) {
          if (skip.has(j)) continue;
          const r = rs[j];
          if (r && cur.widgets[j]?.visible !== false) others.push(r);
        }
        const bw = d.stretch ? W - nx : d.ow;
        renderSpaceGuides(computeSpacingGuides({ x: nx, y: ny, w: bw, h: d.oh }, others), scale);
      }
    };

    const up = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (vgRef.current) vgRef.current.style.display = "none";
      if (hgRef.current) hgRef.current.style.display = "none";
      if (spaceGuideRef.current) spaceGuideRef.current.replaceChildren();
      if (dimRef.current) dimRef.current.style.display = "none";
      const cur = draftRef.current;
      const flush = () => {
        const p = pendingRectsRef.current;
        if (p) {
          pendingRectsRef.current = null;
          setRects(p.rects);
          setPromptRect(p.prompt);
        }
      };
      if (!d || !cur) { flush(); return; }
      if (d.mode === "rotate") {
        const w = cur.widgets[d.i];
        if (d.nrot === undefined || !w) { flush(); return; }
        pendingRectsRef.current = null;
        commitRef.current.pushHistory();
        if (d.nrot) (w as NodeBase).rotation = d.nrot;
        else delete (w as NodeBase).rotation;
        setDraft({ ...cur });
        commitRef.current.onChange();
        return;
      }
      if (d.mode === "resize" && d.gbox && d.gmembers) {
        if (d.gnw === undefined) { flush(); return; }
        const fx = d.gnw / d.gbox.w, fy = (d.gnh ?? d.gbox.h) / d.gbox.h;
        if (Math.abs(fx - 1) < 0.001 && Math.abs(fy - 1) < 0.001) { pendingRectsRef.current = null; return; }
        pendingRectsRef.current = null;
        commitRef.current.pushHistory();
        for (const m of d.gmembers) {
          const w = cur.widgets[m.i] as FreePos & { h?: number; height?: number; size?: number };
          if (!w) continue;
          w.x = Math.round(d.gnx! + (m.x - d.gbox.x) * fx);
          w.y = Math.round(d.gny! + (m.y - d.gbox.y) * fy);
          const member = cur.widgets[m.i];
          if (member.type === "divider") {
            if (member.vertical) member.h = Math.max(1, Math.round(m.h * fy));
            else member.w = Math.max(1, Math.round(m.w * fx));
            continue;
          }
          w.w = Math.max(1, Math.round(m.w * fx));
          const t = member.type;
          if (t === "progress") {
            if ((cur.widgets[m.i] as ProgressWidget).orientation === "v") {
              w.h = Math.max(1, Math.round((w.h ?? m.h) * fy));
            } else {
              w.height = Math.max(1, Math.round((w.height ?? 10) * fy));
            }
          } else if (geomOf(t, metaRef.current).show_h) {
            w.h = Math.max(1, Math.round(m.h * fy));
          } else if (t === "gauge") {
            w.size = Math.min(600, Math.max(48, Math.round((w.size ?? 120) * ((fx + fy) / 2))));
            delete w.w;
          }
        }
        setDraft({ ...cur });
        commitRef.current.onChange();
        return;
      }
      if (d.nx === undefined || d.ny === undefined || d.nw === undefined || d.nh === undefined) {
        flush();
        return;
      }
      pendingRectsRef.current = null;
      commitRef.current.pushHistory();
      if (d.target === "widget" && d.mode === "move" && d.targets && d.targets.length > 1) {
        const scale = scaleRef.current;
        for (const j of d.targets) {
          const p = j === d.i ? { x: d.nx, y: d.ny } : (d.npos?.[j] ?? d.origins?.[j]);
          const wj = cur.widgets[j] as FreePos | undefined;
          if (!wj || !p || (cur.widgets[j] as NodeBase)?.locked) continue;
          wj.x = p.x;
          wj.y = p.y;
          const jnode = boxRefs.current.get(j);
          if (jnode) { jnode.style.left = p.x * scale + "px"; jnode.style.top = p.y * scale + "px"; }
        }
        setDraft({ ...cur });
        commitRef.current.onChange();
        return;
      }
      const scale = scaleRef.current;
      if (d.target === "prompt") {
        if (cur.prompt) { cur.prompt.x = d.nx; cur.prompt.y = d.ny; }
        if (promptBoxRef.current) {
          promptBoxRef.current.style.left = d.nx * scale + "px";
          promptBoxRef.current.style.top = d.ny * scale + "px";
        }
      } else {
        const w = cur.widgets[d.i] as FreePos | undefined;
        if (!w) return;
        if (d.mode === "move") {
          w.x = d.nx;
          w.y = d.ny;
          // 吸附回原网格坐标时 React props 未变不会覆写行内样式，此处主动同步消除错位
          const node = boxRefs.current.get(d.i);
          if (node) {
            node.style.left = d.nx * scale + "px";
            node.style.top = d.ny * scale + "px";
          }
          const host = frameRef.current?.contentDocument?.querySelector(
            `[data-wi="${d.i}"]`,
          ) as HTMLElement | null;
          if (host) {
            host.style.left = d.nx + "px";
            host.style.top = d.ny + "px";
          }
        } else {
          w.x = d.nx;
          w.y = d.ny;
          w.w = d.nw;
          const widget = cur.widgets[d.i];
          const t0 = widget.type;
          if (widget.type === "divider") {
            if (widget.vertical) { delete widget.w; widget.h = d.nh; }
            else delete widget.h;
          } else if (t0 === "progress") {
            if ((cur.widgets[d.i] as ProgressWidget).orientation === "v") w.h = d.nh;
            else (w as ProgressWidget).height = d.nh;
          } else if (geomOf(t0, metaRef.current).show_h) {
            (w as HtmlWidget).h = d.nh;
          }
          if (t0 === "gauge") {
            (w as GaugeWidget).size = Math.max(48, Math.round(d.nw));
            delete w.w;
          }
          if (t0 === "dynicon") {
            (w as DynIconWidget).size = Math.max(12, Math.min(200, Math.round(d.nw)));
            w.w = Math.round(d.nw);
          }
        }
      }
      setDraft({ ...cur });
      commitRef.current.onChange();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [canvasBoxRef, draftRef, frameRef, gridRef, gridStepRef, metaRef, pendingRectsRef, promptRef, rectsRef, scaleRef, setDraft, setPromptRect, setRects, snapRef]);

  return {
    dragRef,
    boxRefs,
    promptBoxRef,
    multiBoxRef,
    vgRef,
    hgRef,
    spaceGuideRef,
    dimRef,
    bandRef,
    startPan,
    startBand,
    onDown,
    onPromptDown,
    onGroupResizeDown,
  };
}
