import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { AidaStatus, HW, LayoutCheck, Metric, Sample } from "../types";

export function useMonitor(stopped: boolean) {
  const [metrics, setMetrics] = useState<Metric[] | null>(null);
  const [hw, setHw] = useState<HW | null>(null);
  const [history, setHistory] = useState<Sample[]>([]);
  const [status, setStatus] = useState<AidaStatus | null>(null);
  const [check, setCheck] = useState<LayoutCheck | null>(null);
  const [auto, setAuto] = useState(true);
  const [offline, setOffline] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef<Promise<void> | null>(null);
  const version = useRef("");
  const generation = useRef(0);
  const lastStatus = useRef(0);

  const reloadMetrics = useCallback(async () => {
    const { metrics } = await api.metrics();
    setMetrics(metrics);
    return metrics;
  }, []);

  // 手动刷新和发布可抢先发起新一轮，旧响应不得覆盖新状态。
  const refreshDetails = useCallback(async () => {
    const id = ++generation.current;
    lastStatus.current = Date.now();
    setRefreshing(true);
    let error = "";
    const results = await Promise.allSettled([
      api.metrics().then(m => { if (id === generation.current) setMetrics(m.metrics); if (m.error) error = m.error; }),
      api.layoutCheck().then(c => { if (id === generation.current) setCheck(c); }),
      api.aidaStatus().then(s => { if (id === generation.current) setStatus(s); }),
    ]);
    if (id !== generation.current) return;
    if (results.some(r => r.status === "rejected")) {
      lastStatus.current = Date.now() - 20000;
      error = "部分状态读取失败，正在重试";
    }
    setRefreshing(false);
    setDetailError(error);
  }, []);

  const poll = useCallback(() => {
    if (pending.current) return pending.current;
    pending.current = api.monitor().then(({hw, history}) => {
      setOffline(false);
      setHw(hw);
      setHistory(history);
      const key = [hw.layout_revision, hw.metrics_revision, hw.exported, hw.degraded].join("/");
      if (key !== version.current || Date.now() - lastStatus.current > 30000) {
        version.current = key;
        void refreshDetails();
      }
    }).catch(() => {
      setOffline(true);
      version.current = "";
    }).finally(() => { pending.current = null; });
    return pending.current;
  }, [refreshDetails]);

  const refreshAll = useCallback(async () => {
    await Promise.all([poll(), refreshDetails()]);
  }, [poll, refreshDetails]);

  useEffect(() => {
    if (stopped || !auto) return;
    const tick = () => { if (!document.hidden) void poll(); };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [auto, stopped, poll]);

  return { metrics, hw, check, history, status, offline, detailError, refreshing, auto, setAuto, reloadMetrics, refreshAll };
}
