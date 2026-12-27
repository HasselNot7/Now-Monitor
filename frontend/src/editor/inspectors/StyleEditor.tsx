import type { StyleField, Widget } from "../../types";
import { SubTitle, TSwitch } from "../../ui";
import { ColorInput, IntField } from "../controls/FieldPrimitives";

/** 外观面板：按后端 style_schema 自动生成控件（颜色 / 滑杆 / 整数 / 开关）。
 * schema 单一来源在 hwobs/widgets.py；清空一个键 = 删掉它（回退主题默认）。 */
export function StyleEditor({ w, schema, onChange }: {
  w: Widget;
  schema: StyleField[];
  onChange: () => void;
}) {
  const get = (key: string): unknown => {
    let node: unknown = w.style;
    for (const p of key.split(".")) {
      if (node && typeof node === "object" && p in (node as Record<string, unknown>)) {
        node = (node as Record<string, unknown>)[p];
      } else return undefined;
    }
    return node;
  };
  const set = (key: string, v: unknown) => {
    if (!w.style || typeof w.style !== "object") w.style = {};
    let node = w.style as Record<string, unknown>;
    const parts = key.split(".");
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!node[p] || typeof node[p] !== "object") node[p] = {};
      node = node[p] as Record<string, unknown>;
    }
    const last = parts[parts.length - 1];
    if (v === undefined || v === "") delete node[last];
    else node[last] = v;
    onChange();
  };

  const bgOn = !!get("bg.color");
  return (
    <div className="flex flex-col gap-2">
      <SubTitle>外观</SubTitle>
      {schema.map(f => {
        const v = get(f.key);
        const dimmed = f.key.startsWith("bg.") && f.key !== "bg.color" && !bgOn;
        return (
          <div key={f.key}
            className={`flex items-center justify-between gap-3 ${dimmed ? "pointer-events-none opacity-40" : ""}`}>
            <span className="min-w-0 flex-1 truncate text-xs text-color-desc">{f.label}</span>
            {f.type === "color" && (
              <ColorInput value={typeof v === "string" ? v : ""} onChange={c => set(f.key, c)} />
            )}
            {f.type === "range" && (
              <input type="range" min={f.min} max={f.max} step={f.step}
                value={typeof v === "number" ? v
                  : typeof f.default === "number" ? f.default : (f.max ?? 1)}
                onChange={e => set(f.key, +e.target.value)}
                className="w-28 cursor-pointer accent-[var(--accent)]" />
            )}
            {f.type === "int" && (
              <IntField v={v} f={f} onSet={n => set(f.key, n)} />
            )}
            {f.type === "bool" && (
              <TSwitch size="sm" isSelected={v === undefined ? !!f.default : !!v}
                onChange={b => set(f.key, b)} />
            )}
          </div>
        );
      })}
    </div>
  );
}
