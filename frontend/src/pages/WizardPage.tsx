import { useEffect, useState } from "react";
import { Cable, MonitorPlay, PanelsTopLeft, RefreshCw } from "lucide-react";
import { api } from "../api";
import type { AidaPlan } from "../types";
import type { Shared } from "../shared";
import { SourceAddress } from "../components/PublishedPreview";
import CopyButton from "../components/CopyButton";
import { TroubleshootModal } from "../widgets";

export default function WizardPage({ shared }: { shared: Shared }) {
  const { status, hw, check, metrics, goto, refreshAll } = shared;
  const [plan, setPlan] = useState<AidaPlan | null>(null);
  const [error, setError] = useState(false);
  const [help, setHelp] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setError(false);
    api.aidaPlan().then(p => { if (current) setPlan(p); })
      .catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [retry, hw?.layout_revision, hw?.metrics_revision, hw?.exported]);
  const connected = hw && !hw.degraded && hw.exported > 0;
  const order = hw?.source_order ?? ["aida64", "hwinfo", "nvml", "winapi"];
  const labels: Record<string, string> = { aida64: "AIDA64", hwinfo: "HWiNFO64", nvml: "NVML", winapi: "Windows" };
  return <div className="guide">
    <div className="page-head">
      <h1>开始使用</h1>
      <button className="button" onClick={() => { setRetry(i => i+1); void refreshAll(); }} disabled={shared.refreshing}>
        <RefreshCw size={15} className={shared.refreshing ? "animate-spin" : ""}/>刷新数据
      </button>
    </div>
    <section className="surface">
      <header className="section-head">
        <h2><Cable size={19}/>1　数据源</h2>
        <div className="flex items-center gap-3">
          <button className="text-link" onClick={() => goto("metrics")}>优先级</button>
          {status && <button className="text-link" onClick={() => setHelp(true)}>排障</button>}
        </div>
      </header>
      <div className="guide-body">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {order.map(id => {
            const st = hw?.source_status?.[id];
            const online = !!st?.online;
            return (
              <span key={id} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${
                online ? "border-success/35 bg-success/10 text-success" : "border-white/10 bg-white/[0.03] text-default-500"
              }`}>
                <i className={`inline-block size-1.5 rounded-full ${online ? "bg-success" : "bg-default-500"}`}/>
                {labels[id] || id}
                {id === "aida64" && connected ? ` · ${hw.exported}` : ""}
              </span>
            );
          })}
        </div>
        {error ? <p className="attention">清单读取失败，请刷新重试。</p> : plan && <>
          <p className="text-xs text-color-desc">AIDA64 候选 {plan.needed_count} 项 · 缺 {plan.missing.length} 项</p>
          {!!plan.missing.length && <details>
            <summary>缺少的候选项 ({plan.missing.length})</summary>
            {plan.missing.map(sid => <div key={sid} className="info-row"><code>{sid}</code>{plan.missing_reasons[sid].join("、")}</div>)}
          </details>}
          <details>
            <summary>合并导出清单（{plan.budget_merged.worst_bytes} / {plan.budget_merged.usable} B）</summary>
            {!plan.fits && <p className="attention">超出共享内存预算，请按需精简。</p>}
            <div className="source-address"><code>{plan.merged_items || "暂无传感器"}</code>
              {plan.merged_items && <CopyButton copyContent={plan.merged_items} label="复制合并清单"/>}</div>
          </details>
        </>}
      </div>
    </section>
    <section className="surface">
      <header className="section-head"><h2><PanelsTopLeft size={18}/>2　指标与版式</h2></header>
      <div className="guide-body">
        <p className="text-xs text-color-desc">已注册 {metrics?.length ?? "—"} 项指标 · 当前 {check?.widgets ?? "—"} 个部件</p>
        <div className="actions"><button className="button" onClick={() => goto("custom")}>注册指标</button>
          <button className="button primary" onClick={() => goto("editor")}>编辑版式</button></div>
      </div>
    </section>
    <section className="surface">
      <header className="section-head"><h2><MonitorPlay size={19}/>3　OBS 浏览器源</h2>
        <span className="text-xs text-color-desc tabular-nums">{check?.canvas_w ?? "—"} × {check?.canvas_h ?? "—"} px</span>
      </header>
      <div className="guide-body">
        <SourceAddress/>
      </div>
    </section>
    <TroubleshootModal status={status} isOpen={help} onClose={() => setHelp(false)}/>
  </div>;
}
