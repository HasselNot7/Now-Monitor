import type { GroupDef, Metric, MetricRef } from "../../types";
import { Btn, FieldLabel, TSwitch } from "../../ui";
import { esc, MetricSelect, MiniBtn, orUndef, outPaths, TF, unesc } from "./FieldPrimitives";

/** 数值组条目行：字符串引用就地改，对象支持前缀/后缀/带单位，比值/差值分别展示。 */
function GroupRow({ arr, i, total, unitAll, allowLabel, metrics, onChange, rebuild, compact }: {
  arr: (string | GroupDef["metrics"][number])[];
  i: number;
  total: number;
  unitAll: boolean;
  allowLabel: boolean;
  metrics: Metric[];
  onChange: () => void;
  rebuild: () => void;
  compact?: boolean;
}) {
  const item = arr[i];
  const del = (
    <Btn isIconOnly variant="ghost" className={compact
      ? "h-8 w-8 min-w-0 shrink-0 rounded-lg text-default-500 hover:bg-danger/15 hover:text-danger"
      : "h-7 w-7 min-w-0 rounded-full text-default-500"}
      title="移除这一项" onPress={() => { arr.splice(i, 1); rebuild(); onChange(); }}>
      ✕
    </Btn>
  );

  const unitOn = typeof item === "object" && item !== null && "unit_on" in item
    ? !!(item as { unit_on?: boolean }).unit_on
    : unitAll || i === total - 1;
  const setUnit = (next: boolean) => {
    if (typeof item === "object" && item !== null) {
      (item as { unit_on?: boolean }).unit_on = next;
    } else {
      arr[i] = { metric: arr[i] as string, unit_on: next };
    }
    rebuild();
    onChange();
  };

  const metricSel = (
    <MetricSelect metrics={metrics}
      value={typeof item === "string" ? item : (item && "metric" in item ? item.metric : undefined)}
      allowEmpty={false} compact={compact}
      onChange={v => {
        if (!v) return;
        if (typeof item === "object" && item !== null) item.metric = v;
        else arr[i] = v;
        onChange();
      }} />
  );

  const unitSwitch = (
    <TSwitch className="shrink-0" aria-label="这个值带单位" title="显示单位"
      isSelected={unitOn} onChange={setUnit} />
  );

  const rowCls = compact ? "flex items-center gap-2" : "my-1 flex items-center gap-1.5";
  const verticalSub = compact && allowLabel;

  if (typeof item === "string") {
    const commitStr = (key: "label" | "suffix", raw: string) => {
      const v = orUndef(unesc(raw));
      if (v === undefined) return;
      arr[i] = { metric: arr[i] as string, [key]: v };
      rebuild(); onChange();
    };
    const prefix = (
      <TF
        aria-label="前缀文字" placeholder="前缀（可空 · \n 换行）"
        className="min-w-0 flex-1 font-poppins" title="直播时显示在这个值前面"
        onBlur={e => commitStr("label", e.target.value)}
      />
    );
    const suffix = (
      <TF
        aria-label="后缀文字" placeholder="后缀（可空 · \n 换行）"
        className="min-w-0 flex-1 font-poppins" title="数值后面显示的内容"
        onBlur={e => commitStr("suffix", e.target.value)}
      />
    );
    if (verticalSub) {
      return (
        <div className="flex flex-col gap-1.5">
          {metricSel}
          <div className="flex items-center gap-2">{prefix}{suffix}{del}</div>
        </div>
      );
    }
    return (
      <div className={rowCls}>
        <div className="min-w-0 flex-1">{metricSel}</div>
        {!allowLabel && unitSwitch}
        {allowLabel && prefix}
        {allowLabel && suffix}
        {del}
      </div>
    );
  }
  if (item && "metric" in item && item.metric) {
    const prefix = (
      <TF
        aria-label="前缀文字" placeholder="前缀（可空 · \n 换行）"
        className="min-w-0 flex-1 font-poppins"
        title={item.label ?? "直播时显示在这个值前面"}
        defaultValue={item.label != null ? esc(item.label) : ""}
        onChange={v => { item.label = orUndef(unesc(v)); onChange(); }}
      />
    );
    const suffix = (
      <TF
        aria-label="后缀文字" placeholder="后缀（可空 · \n 换行）"
        className="min-w-0 flex-1 font-poppins"
        title={item.suffix ?? "数值后面显示的内容"}
        defaultValue={item.suffix != null ? esc(item.suffix) : ""}
        onChange={v => { item.suffix = orUndef(unesc(v)); onChange(); }}
      />
    );
    if (verticalSub) {
      return (
        <div className="flex flex-col gap-1.5">
          {metricSel}
          <div className="flex items-center gap-2">{prefix}{suffix}{del}</div>
        </div>
      );
    }
    return (
      <div className={rowCls}>
        <div className="min-w-0 flex-1">{metricSel}</div>
        {!allowLabel && unitSwitch}
        {allowLabel && prefix}
        {allowLabel && suffix}
        {del}
      </div>
    );
  }
  if (item && "pair" in item) {
    const vals = item.pair!;
    const numField = (text: string, key: "divide" | "digits" | "digits2", val?: number) => (
      <label className="flex items-center gap-1.5 text-xs text-default-500">
        {text}
        <TF type="number" aria-label={text}
          className="w-20 font-poppins" value={String(val ?? "")}
          onChange={v => {
            (item as unknown as Record<string, number | undefined>)[key] = v === "" ? undefined : +v;
            onChange();
          }} />
      </label>
    );
    const sel = (which: 0 | 1) => (
      <div className="min-w-0 flex-1">
        <MetricSelect metrics={metrics} value={vals[which]} allowEmpty={false} compact={compact}
          onChange={v => { if (!v) return; vals[which] = v; onChange(); }} />
      </div>
    );
    return (
      <div className={compact
        ? "flex flex-col gap-2.5 rounded-xl bg-[#1a1a1d] p-3"
        : "my-1 flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] p-2"}>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="flex-none font-poppins text-xs text-default-500" title="两个指标相除">比值</span>
          {sel(0)}
          <span className="flex-none text-default-500">/</span>
          {sel(1)}
          {del}
        </div>
        <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${compact ? "" : "ml-auto"}`}>
          {numField("除以", "divide", item.divide)}
          <label className="flex items-center gap-1.5 text-xs text-default-500">
            单位
            <TF aria-label="单位" className="w-20 font-poppins"
              value={item.unit ?? ""}
              onChange={v => { item.unit = v || undefined; onChange(); }} />
          </label>
          {numField("小数", "digits", item.digits)}
          {numField("分母小数", "digits2", item.digits2)}
          {allowLabel && (
            <label className="flex items-center gap-1.5 text-xs text-default-500">
              前缀
              <TF aria-label="前缀" className="w-24 font-poppins"
                title={item.label ?? "前缀（\\n 换行）"}
                defaultValue={item.label != null ? esc(item.label) : ""}
                onBlur={e => { item.label = orUndef(unesc(e.target.value)); onChange(); }} />
            </label>
          )}
          {allowLabel && (
            <label className="flex items-center gap-1.5 text-xs text-default-500">
              后缀
              <TF aria-label="后缀" className="w-24 font-poppins"
                title={item.suffix ?? "后缀（\\n 换行）"}
                defaultValue={item.suffix != null ? esc(item.suffix) : ""}
                onBlur={e => { item.suffix = orUndef(unesc(e.target.value)); onChange(); }} />
            </label>
          )}
          {!allowLabel && unitSwitch}
        </div>
      </div>
    );
  }
  if (item && "diff" in item) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-[#1a1a1d] px-3 py-2">
        <span className="min-w-0 flex-1 truncate font-poppins text-sm text-default-500">
          差值: {(item.diff || []).join(" − ")}
        </span>
        {del}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[#1a1a1d] px-3 py-2">
      <span className="min-w-0 flex-1 truncate font-jetbrains text-xs text-default-500">{JSON.stringify(item)}</span>
      {del}
    </div>
  );
}

/** 通用 GroupDef 编辑器：直接面向 GroupDef，不绑定 CardItem。
 * cards / value / stackbar / table 全部直接复用，无需“影子卡”强转。 */
export function GroupDefEditor({ value, onInit, title, allowLabel, metrics, onChange, compact }: {
  value?: GroupDef;
  onInit?: (g: GroupDef) => void;
  title: string;
  allowLabel: boolean;
  metrics: Metric[];
  onChange: () => void;
  compact?: boolean;
}) {
  const list = (value?.metrics ?? []) as (string | GroupDef["metrics"][number])[];
  const unitAll = value?.unit_policy === "all";

  const push = (entry: string | MetricRef) => {
    if (value) value.metrics.push(entry);
    else onInit?.({ metrics: [entry] });
    onChange();
  };

  const addItem = () => {
    const first = outPaths(metrics)[0];
    if (first) push(first);
  };

  const addPair = () => {
    const ps = outPaths(metrics);
    if (!ps[0]) return;
    push({ pair: [ps[0], ps[1] ?? ps[0]], digits: 1, digits2: 0 } as MetricRef);
  };

  return (
    <div className={compact ? "flex flex-col gap-2" : "my-2.5 flex items-start gap-3"}>
      <span className={compact ? "" : "w-[110px] flex-none pt-2"}><FieldLabel>{title}</FieldLabel></span>
      <div className="flex min-w-0 flex-col gap-2">
        {list.map((_, i) => (
          <GroupRow key={i} arr={list} i={i} total={list.length} unitAll={unitAll}
            allowLabel={allowLabel} metrics={metrics} onChange={onChange} compact={compact}
            rebuild={() => onChange()} />
        ))}
        <div className="flex gap-2 pt-0.5">
          <MiniBtn title={allowLabel ? "这一行再加一个值" : "这一格再加一个值"} onClick={addItem}>+ 加指标</MiniBtn>
          <MiniBtn title="两个指标相除，比如 显存 已用/总量" onClick={addPair}>+ 加比值</MiniBtn>
        </div>
      </div>
    </div>
  );
}

/** GroupDef 组级分隔符输入。 */
export function GroupSepEditor({ value, onInit, onChange, compact }: {
  value?: GroupDef;
  onInit: (g: GroupDef) => void;
  onChange: () => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "flex flex-col gap-1.5" : "my-2.5 flex items-start gap-3"}>
      <span className={compact ? "" : "w-[110px] flex-none pt-2"}><FieldLabel>分隔符</FieldLabel></span>
      <TF
        aria-label="分隔符"
        defaultValue={value?.sep ?? " · "} className={compact ? "w-full font-poppins" : "w-32 font-poppins"}
        onChange={v => {
          if (value) value.sep = v;
          else onInit({ metrics: [], sep: v });
          onChange();
        }}
      />
    </div>
  );
}
