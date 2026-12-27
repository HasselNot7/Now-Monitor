"""本机 HTTP 接口。流式限制请求大小，业务校验和磁盘操作在线程池执行。"""

import json
import math
import mimetypes

from fastapi import Depends, FastAPI, Query, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__, components, config, overlay, paths, presets, profiles, registry, storage, telemetry, themes, widgets
from .aida import controller
from .sources import aida64, winapi

HTML_FILE = paths.resource("web/monitor.html")
OVERLAY_DIR = paths.resource("web/overlay")   # 叠加层运行时的 ES module 目录
FRONTEND_DIST = paths.resource("frontend/dist")

# StaticFiles 用 mimetypes 猜 .js 的 Content-Type；Windows 注册表可能把它映成
# text/plain，而 <script type="module"> 严格校验 MIME，错了模块直接拒载。
mimetypes.add_type("text/javascript", ".js")

MAX_BODY = 1024 * 1024


class InvalidBody(ValueError):
    pass


def _number(value):
    number = float(value)
    if not math.isfinite(number):
        raise ValueError("数值超出范围")
    return number


async def _json_body(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_BODY:
            raise InvalidBody("请求体不能超过 1 MiB")
        data.extend(chunk)
    try:
        obj = json.loads(data, parse_constant=_number, parse_float=_number)
        json.dumps(obj, ensure_ascii=False).encode("utf-8")
    except (ValueError, RecursionError) as exc:
        raise InvalidBody("JSON 格式、数值或嵌套深度不合法") from exc
    if not isinstance(obj, dict):
        raise InvalidBody("请求体必须是 JSON 对象")
    return obj


def create_app() -> FastAPI:
    app = FastAPI(title="Now-Monitor", docs_url=None, redoc_url=None, openapi_url=None,
                  lifespan=telemetry.lifespan)

    @app.exception_handler(InvalidBody)
    async def invalid_body(request, exc):
        return JSONResponse({"saved": False, "error": str(exc), "errors": [str(exc)]}, status_code=400)

    @app.get("/api/health")
    async def health():
        return JSONResponse({"version": __version__, "sampling": app.state.monitor.latest is not None},
                            headers={"X-Now-Monitor": "1"})

    @app.get("/")
    def overlay_page():
        return FileResponse(HTML_FILE, media_type="text/html; charset=utf-8")

    @app.get("/hw.json")
    async def hw_json():
        frame = app.state.monitor.latest
        if frame is None:
            return JSONResponse({"ok": False, "error": "采样失败，正在重试"}, status_code=503)
        return frame

    @app.get("/api/monitor")
    async def monitor_data():
        monitor = app.state.monitor
        if monitor.latest is None:
            return JSONResponse({"error": "采样失败，正在重试"}, status_code=503)
        return {"hw": monitor.latest, "history": list(monitor.history)}

    @app.get("/overlay.json")
    def overlay_json():
        with storage.lock:
            return JSONResponse(config.read(), headers={"ETag": f'"{storage.revision(config.OVERLAY_FILE)}"'})

    @app.get("/metrics.json")
    def metrics_json():
        return registry.load()

    @app.get("/api/runtime")
    @storage.serialized
    def runtime(preview: bool = False):
        return {"metrics": registry.load()["metrics"], "themes": themes.THEMES,
                "layout": None if preview else config.read(),
                "layout_revision": storage.revision(config.OVERLAY_FILE),
                "metrics_revision": storage.revision(registry.USER_METRICS_FILE)}

    @app.get("/api/widgets/meta")
    def widgets_meta():
        """部件注册表元数据：编辑器据此渲染组件菜单、默认值和「外观」控件，
        渲染器拿 themes 解析 canvas.theme —— 三端单一来源，不再各抄一份。
        categories/category（N1）管「添加部件」菜单的分节：节序/节名/归节都在 widgets.py。"""
        order = [t for t in widgets.MENU_ORDER if t in widgets.WIDGETS]
        order += [t for t in widgets.WIDGETS if t not in order]
        return {
            "order": order,
            "categories": [{"id": cid, "label": label} for cid, label in widgets.CATEGORIES],
            "icons": widgets.ICON_NAMES,
            "mapping_ops": widgets.MAPPING_OPS,
            "widgets": {
                k: {
                    "label": v["label"],
                    "icon": v["icon"],
                    "summary": v["summary"],
                    "defaults": v["defaults"],
                    "style_schema": v["style_schema"],
                    "props_schema": v.get("props_schema") or [],
                    "category": v["category"],
                    "geom": v.get("geom") or widgets._geom(),
                }
                for k, v in widgets.WIDGETS.items()
            },
            "themes": themes.THEMES,
        }

    @app.get("/sensors")
    def sensors_dump():
        return overlay.debug_dump()

    # ---------- 版式校验与配置写盘 ----------

    @app.get("/api/layout-check")
    def layout_check():
        return config.validate(config.read())

    @app.post("/api/layout-check")
    def layout_check_draft(cfg: dict = Depends(_json_body)):
        try:
            return config.validate(cfg)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"errors": [f"校验失败：{e}"], "warnings": [],
                                 "ok": False}, status_code=500)

    @app.put("/api/config")
    @storage.serialized
    def put_config(request: Request, cfg: dict = Depends(_json_body)):
        if conflict := _conflict(request):
            return conflict
        saved, rep = config.save(cfg)
        return JSONResponse({"saved": saved, **rep, "revision": storage.revision(config.OVERLAY_FILE)},
                            status_code=200 if saved else 400)

    def _conflict(request):
        expected = request.headers.get("if-match")
        if expected and expected != f'"{storage.revision(config.OVERLAY_FILE)}"':
            return JSONResponse({"saved": False, "restored": False,
                                 "errors": ["已发布版式已变化，请重新载入，或先把草稿导出为模板"]},
                                status_code=412)
        return None

    @app.post("/api/config/rollback")
    @storage.serialized
    def rollback_config(request: Request):
        if conflict := _conflict(request):
            return conflict
        ok, rep = config.rollback()
        if not ok:
            return JSONResponse({"restored": False, "errors": (rep or {}).get("errors", ["没有可回滚的备份"])},
                                status_code=409)
        return {"restored": True, **rep}

    @app.exception_handler(json.JSONDecodeError)
    async def broken_file(request, exc):
        error = "本地 JSON 文件格式错误，请检查配置或还原备份"
        return JSONResponse({"saved": False, "errors": [error], "error": error}, status_code=500)

    @app.exception_handler(OSError)
    async def storage_failure(request, exc):
        error = f"无法读写本地文件（{exc.strerror}）"
        return JSONResponse({"saved": False, "errors": [error], "error": error}, status_code=500)

    # ---------- AIDA64 导出清单 ----------

    @app.get("/api/aida/status")
    def aida_status():
        st = controller.status()
        try:
            st["windows_net_sampler"] = winapi.net_state()
        except Exception as e:      # noqa: BLE001
            st["windows_net_sampler"] = {"sampling": False, "error": f"{type(e).__name__}: {e}"}
        return st

    @app.get("/api/aida/plan")
    def aida_plan():
        return controller.plan_export()

    # ---------- 自定义指标 ----------

    @app.post("/api/metrics/preset")
    def metrics_preset():
        """一键注册内置指标集（幂等，已存在的原样保留）。新装机的开箱按钮。"""
        try:
            added = registry.seed_builtin()
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"added": 0, "ids": [], "error": f"服务端处理失败：{e}"}, status_code=500)
        return {"added": len(added), "ids": added}

    @app.get("/api/layout/presets")
    def layout_presets():
        """模板库：内置模板 + 用户自存模板，带 source 标记。"""
        return {"presets": presets.list_all()}

    @app.post("/api/layout/presets")
    def layout_preset_add(spec: dict = Depends(_json_body)):
        """把一份版式存为用户模板（编辑器"存为模板"和导入文件共用）。"""
        try:
            entry, problem = presets.add(spec or {})
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"saved": False, "errors": [f"服务端处理失败：{e}"]}, status_code=500)
        if problem:
            return JSONResponse({"saved": False, "errors": [problem]}, status_code=400)
        return {"saved": True, "entry": {**entry, "source": "user"}}

    @app.delete("/api/layout/presets")
    def layout_preset_delete(id: str = Query(...)):
        try:
            removed = presets.remove(id)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"removed": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if not removed:
            return JSONResponse({"removed": False, "error": "没有这个用户模板（内置模板不可删除）"},
                                status_code=404)
        return {"removed": True, "id": id}

    # ---------- 自定义组件（组合存为积木） ----------

    @app.get("/api/layout/components")
    def layout_components():
        return {"components": components.list_all()}

    @app.post("/api/layout/components")
    def layout_component_add(spec: dict = Depends(_json_body)):
        try:
            entry, problem = components.add(spec or {})
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"saved": False, "errors": [f"服务端处理失败：{e}"]}, status_code=500)
        if problem:
            return JSONResponse({"saved": False, "errors": [problem]}, status_code=400)
        return {"saved": True, "entry": entry}

    @app.delete("/api/layout/components")
    def layout_component_delete(id: str = Query(...)):
        try:
            removed = components.remove(id)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"removed": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if not removed:
            return JSONResponse({"removed": False, "error": "没有这个自定义组件"}, status_code=404)
        return {"removed": True, "id": id}

    # ---------- 多版式档位 ----------

    @app.get("/api/profiles")
    def profiles_list():
        return profiles.list_all()

    @app.post("/api/profiles")
    def profiles_save(body: dict = Depends(_json_body)):
        """把当前已发布版式另存为一个档位。"""
        try:
            entry, problem = profiles.save((body or {}).get("name"))
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"saved": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if problem:
            return JSONResponse({"saved": False, "error": problem}, status_code=400)
        return {"saved": True, "entry": entry}

    @app.post("/api/profiles/activate")
    def profiles_activate(body: dict = Depends(_json_body)):
        """切换生效档位（写回 monitor.json，走校验/备份）。"""
        try:
            entry, problem = profiles.activate((body or {}).get("name"))
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"activated": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if problem:
            return JSONResponse({"activated": False, "error": problem}, status_code=400)
        return {"activated": True, "entry": entry}

    @app.delete("/api/profiles")
    def profiles_delete(name: str = Query(...)):
        try:
            removed, problem = profiles.remove(name)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"removed": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if not removed:
            return JSONResponse({"removed": False, "error": problem}, status_code=404)
        return {"removed": True, "name": name}

    @app.get("/api/sensors/unknown")
    def sensors_unknown():
        sensors, _used = aida64.read_sensors()
        if sensors is None:
            return {"ok": False, "error": "AIDA64 未运行或共享内存读不到", "unknown": []}
        unknown = registry.unclaimed_ids(sensors)
        return {"ok": True, "unknown": [
            {"id": sid, "label": sensors[sid][0], "value": sensors[sid][1]}
            for sid in unknown]}

    @app.post("/api/metrics/custom")
    def metrics_custom(spec: dict = Depends(_json_body)):
        sensors, _used = aida64.read_sensors()
        try:
            entry, problem = registry.save_custom(spec or {}, sensors=sensors)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"saved": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if problem:
            return JSONResponse({"saved": False, "error": problem}, status_code=400)
        return {"saved": True, "entry": entry}

    @app.delete("/api/metrics/custom")
    @storage.serialized
    def delete_metrics_custom(id: str = Query(...)):
        try:
            entries = registry.load()["metrics"]
            entry = next((m for m in entries if m.get("id") == id), None)
            if entry:
                from .refs import collect_refs
                used = set(collect_refs(config.read()))
                if id in used or entry.get("out") in used:
                    return JSONResponse({"removed": False, "error": "请先从已发布版式中移除此指标"}, status_code=409)
                if any(id in m.get("sum_of", []) for m in entries):
                    return JSONResponse({"removed": False, "error": "其他派生指标仍依赖此指标"}, status_code=409)
            removed = registry.remove_custom(id)
        except Exception as e:      # noqa: BLE001
            return JSONResponse({"removed": False, "error": f"服务端处理失败：{e}"}, status_code=500)
        if not removed:
            return JSONResponse({"removed": False, "error": "没有这个指标（或已删除）"}, status_code=404)
        return {"removed": True, "id": id}

    # ---------- 退出程序：windowed 打包没有控制台，停服务得有个正经入口 ----------

    @app.post("/api/app/shutdown")
    def app_shutdown(request: Request, body: dict = Depends(_json_body)):
        if not (isinstance(body, dict) and body.get("confirm") is True):
            return {"quitting": False, "reason": "需要 confirm=true：这会停掉本机服务，OBS 叠加层会变空白"}
        server = getattr(request.app.state, "uvicorn_server", None)
        if server is None:
            return {"quitting": False, "reason": "当前环境没有可退出的服务实例（开发/测试）"}
        server.should_exit = True          # uvicorn 优雅退出：发完响应、收完连接再停
        return {"quitting": True}

    # ---------- 管理页：React 构建产物；没构建过就提示构建命令 ----------

    # 管理页是 SPA：HTML 入口绝不能被浏览器缓存，否则换版本后老 origin 一直
    # 卡在旧 bundle（"localhost 能用、127.0.0.1 不能用" 的元凶 —— 浏览器按
    # 域名分别缓存）。带内容哈希的 /admin/assets/* 可长期缓存，唯独入口设 no-cache。
    # 叠加层页 "/" 同理：编辑器的预览 iframe 每次都要拿到最新版 monitor.html。
    @app.middleware("http")
    async def local_http_policy(request, call_next):
        p = request.url.path
        if p.startswith("/api/") and request.method in {"PUT", "POST", "DELETE"}:
            origin = request.headers.get("origin")
            if origin and origin != f"{request.url.scheme}://{request.headers.get('host')}":
                return JSONResponse({"error": "仅允许同源修改"}, status_code=403)
        response = await call_next(request)
        if p.startswith("/api/") or p.endswith(".json") or p == "/sensors":
            response.headers["Cache-Control"] = "no-store"
        if p == "/" or p.startswith("/admin"):
            response.headers["Content-Security-Policy"] = "frame-ancestors 'self'"
        if (p == "/" or p == "/admin" or p == "/admin/"
                or p.startswith("/overlay/") or p.endswith(".html")):
            response.headers["Cache-Control"] = "no-cache"
        return response

    # 叠加层运行时模块（monitor.html 壳引用 /overlay/main.js）。比照 /admin：
    # 目录缺失（比如打包漏带）时优雅降级 —— 服务照常起，只是页面拿不到模块。
    if (OVERLAY_DIR / "main.js").is_file():
        app.mount("/overlay", StaticFiles(directory=OVERLAY_DIR), name="overlay")

    if (FRONTEND_DIST / "index.html").is_file():
        app.mount("/admin", StaticFiles(directory=FRONTEND_DIST, html=True), name="admin")
    else:
        @app.get("/admin")
        def admin_not_built():
            return HTMLResponse(
                "<meta charset='utf-8'><body style='background:#121214;color:#eceff4;"
                "font-family:monospace;padding:40px'>管理页还没构建。"
                "在 frontend/ 里跑 <code>npm ci &amp;&amp; npm run build</code>，"
                "或打包时执行 <code>python build.py</code>（会自动构建）。</body>",
                status_code=503)

    return app
