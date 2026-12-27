import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "../components/Sidebar";
import { useShared } from "../shared";
import { WifiOff } from "lucide-react";

export default function DefaultLayout({ onQuit }: { onQuit: () => void }) {
  const { pathname } = useLocation();
  const { offline, detailError, refreshAll } = useShared();
  const editor = pathname === "/editor";
  if (editor) return <Suspense fallback={<p className="p-6">载入编辑器…</p>}><Outlet /></Suspense>;

  return (
    <div className="workspace">
      <Sidebar onQuit={onQuit} />
      <div className="workspace-body" key={pathname}>
        {(offline || detailError) && <div className="connection-error" role="alert">
          <WifiOff size={16}/> {offline ? "暂时无法获取实时数据，显示上次读数" : detailError}
          <button onClick={refreshAll}>重新连接</button>
        </div>}
        <div className="content">
          <Suspense fallback={<p className="text-color-desc">载入中…</p>}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
