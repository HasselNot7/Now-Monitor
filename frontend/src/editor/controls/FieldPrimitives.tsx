import { Input, Textarea } from "@heroui/input";
import { Select, SelectItem } from "@heroui/select";
import { cn } from "@heroui/theme";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Metric } from "../../types";
import { Btn } from "../../ui";

/** 输入框薄封装：透传常用属性，统一 bordered 样式与 tabular-nums。 */
export type TFProps = {
  className?: string;
  placeholder?: string;
  title?: string;
  type?: string;
  /** 数字框步进：阈值支持小数，step="any" 避免浏览器拦截小数 */
  step?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  "aria-label"?: string;
};

export const TF = ({ className = "", placeholder, title, onChange, onBlur, ...props }: TFProps) => {
  const f = (
    <Input
      className={cn("font-poppins tabular-nums", className)}
      variant="bordered"
      placeholder={placeholder}
      {...(onChange ? { onValueChange: onChange } : {})}
      {...(onBlur ? { onBlur } : {})}
      {...props}
    />
  );
  return title ? <span title={title} className="inline-flex">{f}</span> : f;
};

/** F3② 前缀/后缀提交契约：只认 \n → 真换行、\\ → 反斜杠（单趟从左到右）。 */
export const unesc = (s: string) => s.replace(/\\n|\\\\/g, m => (m === "\\n" ? "\n" : "\\"));
/** unesc 的逆：真换行/反斜杠转回字面量，避免单行输入框吃掉换行。 */
export const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n");
/** F3③ 不 trim：首尾空格是合法内容；纯空白视作「未填写」→ 删键回默认。 */
export const orUndef = (s: string) => (/^\s*$/.test(s) ? undefined : s);

export const TFArea = ({ className = "", rows, placeholder, onChange, ...props }:
  TFProps & { rows?: number }) => (
  <Textarea
    className={cn("font-poppins", className)}
    variant="bordered"
    rows={rows}
    placeholder={placeholder}
    {...(onChange ? { onValueChange: onChange } : {})}
    {...props}
  />
);

export const outPaths = (metrics: Metric[]): string[] => metrics.filter(m => m.out).map(m => m.out!);

const NONE = "__none__";

export function MetricSelect({ metrics, value, allowEmpty = true, compact, onChange }: {
  metrics: Metric[];
  value?: string;
  allowEmpty?: boolean;
  compact?: boolean;
  onChange: (v: string) => void;
}) {
  const selected = value ?? (allowEmpty ? NONE : null);
  const opt = (p: string): { primary: string; secondary?: string } => {
    const name = metrics.find(m => m.out === p)?.name || p;
    return { primary: name, secondary: name === p ? undefined : p };
  };
  const options = [
    ...(value ? [{ id: value, ...opt(value) }] : []),
    ...(allowEmpty ? [{ id: NONE, primary: "None" }] : []),
    ...metrics.filter(m => m.out && m.out !== value).map(m => ({ id: m.out!, ...opt(m.out!) })),
  ];
  return (
    <Select
      aria-label="选择指标"
      className={cn(compact ? "w-full" : "w-[240px] flex-none", "font-jetbrains")}
      classNames={{
        trigger: "min-h-12 h-auto px-4 cursor-pointer transition-background !duration-150",
        innerWrapper: "py-1.5",
        popoverContent: "rounded-2xl",
      }}
      items={options}
      disallowEmptySelection={!allowEmpty}
      selectedKeys={selected ? new Set([selected]) : new Set<string>()}
      onSelectionChange={keys => {
        if (!(keys instanceof Set) || keys.size === 0) return;
        const k = [...keys][0];
        onChange(!k || k === NONE ? "" : String(k));
      }}
      renderValue={items => <span className="truncate">{items[0]?.data?.primary ?? ""}</span>}
    >
      {(o) => (
        <SelectItem key={o.id} textValue={`${o.primary} ${o.secondary ?? ""}`}
          className="min-h-14 mb-1 last:mb-0"
          classNames={{ base: "px-3 py-2.5" }}>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-base">{o.primary}</span>
            {o.secondary && (
              <span className="truncate text-xs font-jetbrains text-default-400">{o.secondary}</span>
            )}
          </span>
        </SelectItem>
      )}
    </Select>
  );
}

export const MiniBtn = ({ onClick, title, children }: {
  onClick: () => void; title?: string; children: React.ReactNode;
}) => (
  <Btn size="sm" className="h-8 rounded-lg bg-[#1a1a1d] px-3 font-poppins text-sm text-foreground hover:bg-[#222226]"
    title={title} onPress={onClick}>
    {children}
  </Btn>
);

/** 原生取色器 + 清除按钮（清空 = 回到默认/继承主题）。 */
export function ColorInput({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return (
    <span className="flex items-center gap-1">
      <input type="color" value={value || "#888888"} onChange={e => onChange(e.target.value)}
        className="size-6 cursor-pointer rounded-md border border-white/10 bg-transparent p-0.5"
        title="选颜色" />
      {value && (
        <button type="button" title="恢复默认（清空）" onClick={() => onChange("")}
          className="grid size-5 place-items-center rounded text-default-500 transition-colors hover:bg-white/10 hover:text-foreground">
          <X size={11} />
        </button>
      )}
    </span>
  );
}

/** 整数字段：输入中用本地文本态不打断键入，失焦时钳制落回；清空 = 删键回默认。 */
export function IntField({ v, f, onSet }: {
  v: unknown;
  f: { label: string; min?: number; max?: number; default?: number | string | boolean };
  onSet: (n: number | undefined) => void;
}) {
  const [text, setText] = useState(v === undefined ? "" : String(v));
  const editingRef = useRef(false);
  useEffect(() => {
    if (!editingRef.current) setText(v === undefined ? "" : String(v));
  }, [v]);
  const clamp = (t: string): number | undefined => {
    if (t === "") return undefined;
    return Math.max(f.min ?? 0, Math.min(f.max ?? 999, Math.round(+t) || 0));
  };
  return (
    <TF type="number" className="w-16" aria-label={f.label}
      value={text} placeholder={String(f.default ?? "")}
      onChange={t => {
        editingRef.current = true;
        setText(t);
        onSet(clamp(t));
      }}
      onBlur={() => {
        editingRef.current = false;
        const num = clamp(text);
        onSet(num);
        setText(num === undefined ? "" : String(num));
      }} />
  );
}
