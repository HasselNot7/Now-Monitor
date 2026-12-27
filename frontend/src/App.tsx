import { Modal, ModalBody, ModalContent, ModalFooter, ModalHeader } from "@heroui/modal";
import { MotionConfig } from "framer-motion";
import { lazy, useCallback, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { toast } from "./lib/toast";
import { SharedContext, SharedPage } from "./shared";
import type { Shared } from "./shared";
import { useMonitor } from "./hooks/useMonitor";
import { Btn } from "./ui";
import DefaultLayout from "./layouts/DefaultLayout";
const WizardPage = lazy(() => import("./pages/WizardPage"));
import StatusPage from "./pages/StatusPage";
const EditorPage = lazy(() => import("./pages/EditorPage"));
const CustomMetricsPage = lazy(() => import("./pages/CustomMetricsPage"));
const MetricsTablePage = lazy(() => import("./pages/MetricsTablePage"));

/** 旧版 localStorage 视图 id → 新 hash 路由（保留用户上次停留的页面）。 */
const VIEW_PATH: Record<string, string> = {
  start: "/start", status: "/status", editor: "/editor",
  custom: "/custom", metrics: "/metrics",
};
const PATH_VIEW: Record<string, string> = Object.fromEntries(
  Object.entries(VIEW_PATH).map(([k, v]) => [v, k]));

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [quitDone, setQuitDone] = useState(false);
  const monitor = useMonitor(quitDone);

  // 记住用户停留的页面（旧的 switchView 语义：localStorage + goto）
  useEffect(() => {
    const v = PATH_VIEW[pathname];
    if (v) localStorage.setItem("hwoverlay.view", v);
  }, [pathname]);

  const goto = useCallback((view: string) => {
    navigate(VIEW_PATH[view] ?? "/status");
  }, [navigate]);

  const doQuit = async () => {
    try {
      const rep = await api.shutdownApp();
      if (!rep.quitting) {
        toast.danger("没能退出", { description: rep.reason, timeout: 6000 });
        return;
      }
    } catch {
      toast.danger("无法确认服务是否已退出，请检查本地连接");
      return;
    }
    setQuitDone(true);
  };

  const shared: Shared = { ...monitor, goto };

  if (quitDone) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="max-w-md px-6 text-center">
          <h1 className="text-3xl font-bold leading-9 text-white">Now Monitor 已退出</h1>
          <p className="mt-3 text-sm leading-6 text-color-desc">
            OBS 叠加层已停止。要再启动，双击 Now-Monitor.exe；本页面可以关掉了。
          </p>
        </div>
      </div>
    );
  }

  // 路由包装见 shared.ts 的 SharedPage（模块级组件，页面不会因 App 重渲染而重挂载）
  const saved = localStorage.getItem("hwoverlay.view") || "status";

  return (
    <MotionConfig reducedMotion="user">
      <SharedContext.Provider value={shared}>
        <Routes>
          <Route element={
            <DefaultLayout onQuit={() => setConfirmQuit(true)} />
          }>
            <Route path="/" element={<Navigate replace to={VIEW_PATH[saved] ?? "/status"} />} />
            <Route element={<SharedPage Page={WizardPage} />} path="/start" />
            <Route element={<SharedPage Page={StatusPage} />} path="/status" />
            <Route element={<SharedPage Page={EditorPage} />} path="/editor" />
            <Route element={<SharedPage Page={CustomMetricsPage} />} path="/custom" />
            <Route element={<SharedPage Page={MetricsTablePage} />} path="/metrics" />
            <Route element={<Navigate replace to="/start" />} path="*" />
          </Route>
        </Routes>

        {/* 退出确认：停服务会连累 OBS 叠加层，让用户带着预期点下去 */}
        <Modal isOpen={confirmQuit} size="sm" onOpenChange={setConfirmQuit}>
          <ModalContent>
            {() => (
              <>
                <ModalHeader className="flex flex-col gap-1 text-xl">退出 Now Monitor？</ModalHeader>
                <ModalBody>
                  <p className="text-sm leading-6 text-color-desc">
                    OBS 里的叠加层会变空白。要再启动，双击 Now-Monitor.exe。
                  </p>
                </ModalBody>
                <ModalFooter>
                  <Btn variant="secondary" className="bg-[#27272a]" onPress={() => setConfirmQuit(false)}>取消</Btn>
                  <Btn variant="danger" onPress={() => { setConfirmQuit(false); doQuit(); }}>退出</Btn>
                </ModalFooter>
              </>
            )}
          </ModalContent>
        </Modal>
      </SharedContext.Provider>
    </MotionConfig>
  );
}
