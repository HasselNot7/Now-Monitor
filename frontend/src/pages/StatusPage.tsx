import { useState } from "react";
import { ArrowRight, ChevronRight, Database, PencilRuler, RefreshCw, Radio, TriangleAlert } from "lucide-react";
import type { Shared } from "../shared";
import { TroubleshootModal } from "../widgets";
import { MonitorCards } from "../components/MonitorCards";
import PublishedPreview from "../components/PublishedPreview";

export default function StatusPage({ shared }: { shared: Shared }) {
  const { status, hw, check, history, auto, offline, refreshing, refreshAll, goto } = shared;
  const [trouble, setTrouble] = useState(false);
  const budget = check?.budget;
  const readable = hw && !hw.degraded;
  const updated = hw && new Date(hw.ts * 1000).toLocaleTimeString("zh-CN", {hour12: false});
  const pct = hw?.shm.pct;
  const warn = (pct ?? 0) > 90 || budget?.fits === false;
  const issues = [...(check?.errors ?? []), ...(check?.warnings ?? [])];
  const source = !hw ? "检测中" : !readable ? "未连接" : hw.exported ? "已连接" : "无导出";
  return <div className="dashboard">
    <div className="page-head">
      <h1>状态总览</h1>
      <div className="actions">
        <span className="last-sample"><i className={hw && auto && !offline ? "dot" : "dot muted"}/>
          {offline ? "连接中断" : !auto ? "已暂停" : updated ? "实时更新" : "正在连接"} <time>{updated}</time>
        </span>
        <button className="button" title="刷新数据" disabled={refreshing} onClick={refreshAll}>
          <RefreshCw size={16} className={refreshing ? "animate-spin" : ""}/>
        </button>
        <button className="button primary" onClick={() => goto("editor")}><PencilRuler size={16}/>编辑版式</button>
      </div>
    </div>
    {shared.metrics?.length === 0 && <div className="notice">还没有注册指标，先选择需要显示的传感器。
      <button onClick={() => goto("custom")}>注册指标 <ArrowRight size={14}/></button></div>}
    {issues.length > 0 && (check?.widgets || check?.errors.length) ? <div className="notice"><TriangleAlert size={16}/>{issues.join(" · ")}
      <button onClick={() => goto("editor")}>检查版式</button></div> : null}
    <MonitorCards hw={hw} history={history}/>
    <PublishedPreview shared={shared}/>
    <div className="diagnostics">
      <section className="surface info-card">
        <header className="section-head"><h2><Radio size={19}/>数据源</h2>
          <button className="text-link" onClick={() => goto("metrics")}>指标总表 <ArrowRight size={14}/></button>
        </header>
        <div className="info-body">
          <button className="info-row" onClick={() => setTrouble(true)} title="连接排障">
            AIDA64 <span className={readable && hw.exported ? "healthy" : "attention"}>
              <i className="dot"/>{source}<ChevronRight size={14}/></span>
          </button>
          {!!hw?.active_sources?.length && (
            <div className="info-row">活跃数据源<b>{hw.active_sources.join(" · ")}</b></div>
          )}
          <div className="info-row">导出传感器<b>{hw?.exported ?? "—"} 个</b></div>
          <div className="info-row">已注册指标<b>{shared.metrics?.length ?? "—"} 个</b></div>
          <details>
            <summary>查看连接详情</summary>
            <p>安装目录　{status?.install || "未找到"}</p>
            <p>配置文件　{status?.ini || "未找到"}</p>
            <p>Windows 网卡采样　{status?.windows_net_sampler?.sampling ? "运行中" : "未启用"}</p>
            {hw?.degraded && <p>{hw.degraded}</p>}
            {!!hw?.missing.length && <p>无读数　{hw.missing.join("、")}</p>}
          </details>
        </div>
      </section>
      <section className="surface info-card">
        <header className="section-head"><h2><Database size={18}/>共享内存</h2>
          <button className="text-link" onClick={() => goto("start")}>导出清单 <ArrowRight size={14}/></button>
        </header>
        <div className="info-body">
          <div className="usage"><strong className={warn ? "attention" : ""}>{pct ?? "—"}<small>%</small></strong>
            <span>{hw?.shm.bytes ?? "—"} / {hw?.shm.limit ?? "—"} B</span></div>
          <div className={`meter ${warn ? "warn" : ""}`}><div style={{width: Math.min(100,pct ?? 0)+"%"}}/></div>
          <div className="info-row">最坏占用 / 可用预算<b>{budget ? budget.worst_bytes + " / " + budget.usable + " B" : "—"}</b></div>
          <div className="info-row">截断风险<span className={!budget ? "" : warn ? "attention" : "healthy"}>
            {!budget ? "待检测" : !budget.fits ? "超出预算" : warn ? "接近上限" : "低"}
          </span></div>
          <details><summary>查看预算详情</summary>
            <p>版式需要 {budget?.count ?? "—"} 个传感器，典型占用 {budget?.typical_bytes ?? "—"} B。</p>
            {budget && !budget.fits && <p>预计从第 {(budget.truncated_at ?? 0) + 1} 个传感器开始截断。</p>}
          </details>
        </div>
      </section>
    </div>
    <TroubleshootModal status={status} isOpen={trouble} onClose={() => setTrouble(false)}/>
  </div>;
}
