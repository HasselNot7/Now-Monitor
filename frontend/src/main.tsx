import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import App from "./App";
import { Provider } from "./Provider";
import { EnvProvider } from "./contexts/EnvContext";
import "@fontsource-variable/inter/index.css";
import "@fontsource-variable/noto-sans-sc/index.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "overlayscrollbars/overlayscrollbars.css";
import "./index.css";
import "./workspace.css";

// HashRouter 而不是 NP 的 BrowserRouter：我们把 dist 挂在 FastAPI 的 /admin 下，
// 静态文件服务没有 SPA fallback，#/ 路由不需要服务端配合。
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <EnvProvider>
      <HashRouter>
        <Provider>
          <main className="dark text-foreground w-full h-full">
            <App />
          </main>
        </Provider>
      </HashRouter>
    </EnvProvider>
  </React.StrictMode>,
);
