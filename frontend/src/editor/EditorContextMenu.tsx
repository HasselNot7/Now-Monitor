import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, Copy, Package, Trash2, Ungroup,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface CtxMenu {
  x: number;
  y: number;
  kind: "widget" | "prompt";
  i: number;
}

type Action = [label: string, icon: LucideIcon, run: () => void, shortcut?: string];

export function EditorContextMenu({
  menu, multi, widgetType, close, duplicateWidget, duplicateWidgets,
  explodeCards, explodeChips, saveSelectionAsComponent, moveLayer,
  toFront, toBack, removeWidget, removeWidgets, resetPromptPos, removePrompt,
}: {
  menu: CtxMenu;
  multi: number[];
  widgetType?: string;
  close: () => void;
  duplicateWidget: (i: number) => void;
  duplicateWidgets: (indices: number[]) => void;
  explodeCards: (i: number) => void;
  explodeChips: (i: number) => void;
  saveSelectionAsComponent: () => void;
  moveLayer: (i: number, dir: 1 | -1) => void;
  toFront: (i: number) => void;
  toBack: (i: number) => void;
  removeWidget: (i: number) => void;
  removeWidgets: (indices: number[]) => void;
  resetPromptPos: () => void;
  removePrompt: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { i } = menu;
  const actions: Action[] = [];
  if (menu.kind === "prompt") {
    actions.push(
      ["回到默认位置", ArrowUpToLine, resetPromptPos],
      ["删除命令行装饰", Trash2, removePrompt, "Delete"],
    );
  } else if (multi.length > 1 && multi.includes(i)) {
    actions.push(
      ["复制全部", Copy, () => duplicateWidgets(multi), "Ctrl+D"],
      ["存为组件", Package, saveSelectionAsComponent],
      ["删除全部", Trash2, () => removeWidgets(multi), "Delete"],
    );
  } else {
    actions.push(["复制", Copy, () => duplicateWidget(i), "Ctrl+D"]);
    if (widgetType === "cards") actions.push(["拆成原子件", Ungroup, () => explodeCards(i)]);
    if (widgetType === "chips") actions.push(["拆成数值组", Ungroup, () => explodeChips(i)]);
    actions.push(
      ["上移一层", ChevronUp, () => moveLayer(i, 1)],
      ["下移一层", ChevronDown, () => moveLayer(i, -1)],
      ["置于顶层", ArrowUpToLine, () => toFront(i)],
      ["置于底层", ArrowDownToLine, () => toBack(i)],
      ["删除", Trash2, () => removeWidget(i), "Delete"],
    );
  }

  useLayoutEffect(() => {
    const el = ref.current!;
    // 优先在指针右下方展开，空间不足时翻转，极小窗口内允许滚动。
    const place = (at: number, size: number, limit: number) => {
      const edge = limit - size - 8;
      return Math.max(8, Math.min(edge, at <= edge ? at : at - size));
    };
    const position = () => {
      const { width, height } = el.getBoundingClientRect();
      el.style.left = place(menu.x, width, window.innerWidth) + "px";
      el.style.top = place(menu.y, height, window.innerHeight) + "px";
    };
    const outside = (event: Event) => { if (!event.composedPath().includes(el)) close(); };
    const observer = new ResizeObserver(position);
    observer.observe(el);
    position();
    el.focus({ preventScroll: true });
    window.addEventListener("resize", position);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("wheel", outside, { passive: true });
    window.addEventListener("blur", close);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("wheel", outside);
      window.removeEventListener("blur", close);
    };
  }, [menu, close]);

  return createPortal(<div className="studio-context" ref={ref} role="menu" aria-label="图层操作" tabIndex={-1}
    onContextMenu={e => e.preventDefault()}
    onKeyDown={e => {
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = Array.from(e.currentTarget.querySelectorAll("button"));
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = e.key === "ArrowDown" ? current + 1 : current < 0 ? items.length - 1 : current - 1;
        items[(next + items.length) % items.length].focus();
      } else if (e.key === "Enter" || e.key === " ") {
        e.stopPropagation();
      } else if (!["Control", "Meta", "Shift", "Alt"].includes(e.key)) close();
    }}>
    {actions.map(([label, Icon, run, shortcut]) => (
      <button key={label} role="menuitem" tabIndex={-1} type="button"
        className={Icon === Trash2 ? "text-danger" : ""}
        onClick={() => { close(); run(); }}>
        <Icon size={15}/>{label}
        {shortcut && <span>{shortcut}</span>}
      </button>
    ))}
  </div>, document.body);
}
