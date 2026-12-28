import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DynIconRule, MappingOp, Metric } from "../../types";
import { Btn, FieldLabel, Hint, TSwitch } from "../../ui";
import { TF } from "./FieldPrimitives";

/** 内置图标的中文注：纯装饰，查不到就退回名字本身；图标清单 SSOT 在后端 ICON_NAMES。 */
const ICON_CN: Record<string, string> = {
  cpu: "CPU", gpu: "显卡", temp: "温度", flame: "火焰", power: "电源", bolt: "闪电",
  fan: "风扇", gauge: "仪表", pulse: "心跳", wifi: "WiFi", net: "网络",
  upload: "上传", download: "下载", disk: "磁盘", ram: "内存", clock: "时钟",
  alert: "告警", shield: "安全", screen: "屏幕", liquid: "水冷",
};

export const iconLabel = (n: string) => (ICON_CN[n] ? `${n} · ${ICON_CN[n]}` : n);

/** 阈值输入：本地文本态防打断键入，不取整（支持小数阈值）。 */
function ThresholdField({ v, scale, onSet }: {
  v?: number; scale?: number; onSet: (n: number | undefined) => void;
}) {
  const [text, setText] = useState(v === undefined ? "" : String(v));
  const editingRef = useRef(false);
  useEffect(() => {
    if (!editingRef.current) setText(v === undefined ? "" : String(v));
  }, [v]);
  const title = scale && scale !== 1
    ? `按显示口径比较：原始值 ÷ ${scale}（不四舍五入）` : "阈值（按显示口径，不四舍五入）";
  return (
    <TF type="number" step="any" className="w-24 min-w-0" title={title} aria-label="阈值"
      value={text} placeholder="0"
      onChange={t => {
        editingRef.current = true;
        setText(t);
        onSet(t === "" || !Number.isFinite(+t) ? undefined : +t);
      }}
      onBlur={() => { editingRef.current = false; }} />
  );
}

/** 映射行列表公共编辑体（dynicon 属性面板与 table 状态图标列共用）。
 * 算子与图标清单全部由调用方传入（来自后端 meta），不在此硬编码。 */
export function MappingList({ label, rows, ops, icons, metric, commit, emptyHint }: {
  label: string; rows: DynIconRule[]; ops: MappingOp[]; icons: string[];
  metric?: Metric; commit: (next: DynIconRule[]) => void; emptyHint?: string;
}) {
  const patch = (i: number, p: Partial<DynIconRule>) =>
    commit(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const needsValue = (op: string) => (ops.find(o => o.id === op)?.needs_value ?? true);
  const tiny = "h-7 min-w-0 w-7 px-0";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <FieldLabel>{label}</FieldLabel>
        <Btn size="sm" variant="ghost" className="h-7 shrink-0 rounded-lg px-2 text-xs"
          title="在末尾加一行映射"
          onPress={() => commit([...rows, {
            op: (ops[0]?.id ?? ">=") as DynIconRule["op"], value: 0, icon: icons[0] ?? "pulse",
          }])}>
          <Plus size={13} className="mr-1" />加一行
        </Btn>
      </div>
      {!rows.length && (
        <Hint className="text-sm">{emptyHint || "还没有映射行 —— 图标恒等于兜底，不会随数值变。"}</Hint>
      )}
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl border border-white/[0.07] bg-black/25 p-2">
          <div className="flex items-center gap-1.5">
            <select value={r.op} aria-label="条件"
              onChange={e => {
                const op = e.target.value as DynIconRule["op"];
                patch(i, needsValue(op) ? { op } : { op, value: undefined });
              }}
              className="h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
              {(ops.length ? ops : [{ id: r.op, label: r.op, needs_value: true }]).map(o =>
                <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            {needsValue(r.op) && (
              <ThresholdField v={r.value} scale={metric?.divide ?? 1}
                onSet={n => patch(i, { value: n })} />
            )}
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="上移"
              onPress={() => move(i, -1)}><ChevronUp size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="ghost" className={tiny} title="下移"
              onPress={() => move(i, 1)}><ChevronDown size={14} /></Btn>
            <Btn isIconOnly size="sm" variant="danger" className={tiny} title="删除这行"
              onPress={() => commit(rows.filter((_, j) => j !== i))}><X size={14} /></Btn>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <select value={r.icon} aria-label="图标"
              onChange={e => patch(i, { icon: e.target.value })}
              className="h-8 min-w-0 flex-1 cursor-pointer rounded-lg border border-white/10 bg-[#1a1a1d] px-2 text-sm text-foreground outline-none">
              {(icons.length ? icons : [r.icon]).map(n =>
                <option key={n} value={n}>{iconLabel(n)}</option>)}
            </select>
            <span className="flex shrink-0 items-center gap-1.5 text-xs text-color-desc">告警色
              <TSwitch size="sm" isSelected={!!r.high}
                onChange={b => patch(i, { high: b || undefined })} />
            </span>
          </div>
          {metric?.na_zero && (r.op === "zero" || r.op === "nonzero") && (
            <Hint className="text-xs">该指标把 0 当缺数据（注册表 na_zero），
              这行等值判断不会命中 —— 要「开/关」语义请换 cpu.usage / net.* 这类指标。</Hint>
          )}
        </div>
      ))}
    </div>
  );
}
