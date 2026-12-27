import type React from "react";
import { useEffect, useRef, useState } from "react";

/** 可拖调宽面板的通用 Hook（左/右面板共用，记住宽度到 localStorage）。
 * dir: 1 = 把手在右缘（向右拖变宽）；-1 = 把手在左缘（向左拖变宽）。 */
export function useResizableWidth(
  storageKey: string,
  def: number,
  min: number,
  max: number,
  dir: 1 | -1,
) {
  const [width, setWidth] = useState(() => {
    const n = Number(localStorage.getItem(storageKey));
    return Number.isFinite(n) && n >= min && n <= max ? n : def;
  });
  const widthRef = useRef(width);
  widthRef.current = width;
  const dragRef = useRef<{ x: number; w: number } | null>(null);

  useEffect(() => {
    const move = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      setWidth(Math.max(min, Math.min(max, d.w + dir * (e.clientX - d.x))));
    };
    const up = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      localStorage.setItem(storageKey, String(widthRef.current));
      document.body.style.cursor = "";
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [storageKey, min, max, dir]);

  const onStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { x: e.clientX, w: widthRef.current };
    document.body.style.cursor = "col-resize";
  };

  return { width, onStartResize };
}
