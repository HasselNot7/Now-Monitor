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
  return <div className="guide">
    <div className="page-head">
      <h1>开始使用</h1>
      <button className="button" onClick={() => { setRetry(i => i+1); void refreshAll(); }} disabled={shared.refreshing}>
        <RefreshCw size={15} className={shared.refreshing ? "animate-spin" : ""}/>刷新数据
      </button>
    </div>
    <section className="surface">
      <header className="section-head">
        <h2><Cable size={19}/>1　连接 AIDA64</h2>
        {status && <button className="text-link" onClick={() => setHelp(true)}>连接排障</button>}
      </header>
      <div className="guide-body">
        <p>{connected ? <span className="healthy">已读取 {hw.exported} 个传感器</span> :
          !hw ? "检测中…" : "启动 AIDA64，在「偏好设置 → 硬件监视工具 → 外部程序」启用共享内存，并在 SensorData 页选择传感器。"}</p>
        {error ? <p className="attention">清单读取失败，请刷新重试。</p> : plan && <>
          <p>当前版式涉及 {plan.needed_count} 个候选传感器，{plan.missing.length} 个未导出。部分指标有备用来源，只需选择本机可用的一项。</p>
          {!!plan.missing.length && <details>
            <summary>查看缺少的候选项</summary>
            {plan.missing.map(sid => <div key={sid} className="info-row"><code>{sid}</code>{plan.missing_reasons[sid].join("、")}</div>)}
          </details>}
          <details>
            <summary>查看并复制合并清单</summary>
            <p>保留现有传感器并补齐候选项，预计最多占用 {plan.budget_merged.worst_bytes} / {plan.budget_merged.usable} B。程序不会修改 AIDA64 配置。</p>
            {!plan.fits && <p className="attention">超出预算，请按需选择，避免末尾数据被截断。</p>}
            <div className="source-address"><code>{plan.merged_items || "暂无传感器"}</code>
              {plan.merged_items && <CopyButton copyContent={plan.merged_items} label="复制合并清单"/>}</div>
          </details>
        </>}
      </div>
    </section>
    <section className="surface">
      <header className="section-head"><h2><PanelsTopLeft size={18}/>2　选择指标和版式</h2></header>
      <div className="guide-body">
        <p>已注册 {metrics?.length ?? "—"} 个指标，当前版式有 {check?.widgets ?? "—"} 个部件。可以从编辑器的模板库载入内置版式，调整后点击「保存并发布」。</p>
        <div className="actions"><button className="button" onClick={() => goto("custom")}>注册指标</button>
          <button className="button primary" onClick={() => goto("editor")}>编辑版式</button></div>
      </div>
    </section>
    <section className="surface">
      <header className="section-head"><h2><MonitorPlay size={19}/>3　添加 OBS 浏览器源</h2></header>
      <div className="guide-body">
        <p>在 OBS 中添加「浏览器」源，取消勾选「本地文件」，填入以下地址。</p>
        <SourceAddress/>
        <p>宽 {check?.canvas_w ?? "—"} px　高 {check?.canvas_h ?? "—"} px。版式会自动更新，若更改画布尺寸，请同步调整浏览器源的宽高。</p>
      </div>
    </section>
    <TroubleshootModal status={status} isOpen={help} onClose={() => setHelp(false)}/>
  </div>;
}
