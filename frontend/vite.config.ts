import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// 开发时 python 服务跑在 8765，vite 跑在 5173；API 走代理，无 CORS 问题。
// 构建产物 dist/ 由 FastAPI 在 /admin 下静态服务。
const BACKEND = "http://127.0.0.1:8765";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/framer-motion/") || id.includes("/motion-")) return "motion";
          if (id.includes("/@react-") || id.includes("/react-aria") || id.includes("/react-stately")) return "aria";
          if (/\/(react|react-dom|scheduler)\//.test(id)) return "react";
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": BACKEND,
      "/hw.json": BACKEND,
      "/overlay": BACKEND,   // 叠加层运行时模块（monitor.html 壳引用 /overlay/main.js）；
                             // 前缀也盖住 /overlay.json，上面那条保留作显式声明
      "/metrics.json": BACKEND,
      "/sensors": BACKEND,
      // 编辑器预览 iframe 的同源入口：/preview?preview=1 → 后端的 /。
      // 直接跨域指到 8765 的话，contentDocument 是 null，拖动时没法直改
      // iframe 里的宿主节点做跟手预览（见 EditorPage 的 BACKEND）。
      "^/preview": { target: BACKEND, rewrite: path => path.replace(/^\/preview/, "") || "/", changeOrigin: true },
    },
  },
  base: "/admin/",
});
