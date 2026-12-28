"""命令行入口：`python -m hwobs`（或等价的 `python -m hwobs.app`）。"""

import socket
import threading
from http.client import HTTPConnection, HTTPException
import sys
import time
import webbrowser

import uvicorn

from . import config, overlay, paths, presets, registry
from .api import create_app
from .sources import aida64

PORT = 8875 if paths.STUDIO_PREVIEW else 8765


def print_banner(port):
    s = overlay.snapshot()
    print(f"AIDA64 共享内存 -> http://127.0.0.1:{port}/   管理页 /admin   调试 /sensors")
    try:
        rep = config.validate(config.read())
    except (OSError, ValueError):
        print("无法读取 monitor.json，请从管理页还原备份。")
        return
    for e in rep["errors"]:
        print(f"  !! 版式错误: {e}")
    for w in rep["warnings"]:
        print(f"  ~~ 版式提醒: {w}")
    if not s.get("ok"):
        print(f"  !! {s.get('error')}")
        return
    print(f"  AIDA64 导出 {s['exported']} 个传感器，共享内存 {s['shm']['bytes']}/{aida64.SHM_SIZE} "
          f"= {s['shm']['pct']}%，活动网卡 {s['net']['active_nics']}")
    if s["shm"]["pct"] > 90:
        print("  !! 共享内存快满了：AIDA64 会静默截断最后的条目，请去掉几个传感器")
    if s["missing"]:
        print(f"  缺少: {', '.join(s['missing'])}")
        print("  请自己在 AIDA64 里把传感器加进共享内存导出清单（管理页「开始使用」里有对照表和可复制的补全清单）")
    else:
        print("  所需传感器齐全")


def bind_port(start=PORT, tries=6):
    """端口被占就往后退。OBS 里的 URL 取决于最终端口，所以调用方必须把它显示出来。"""
    for i in range(tries):
        port = start + i
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
        return port
    raise SystemExit(f"端口 {start}-{start + tries - 1} 全被占用，服务没起来")


def already_running():
    """命名互斥量判是否已有实例。双击两次 exe 会起两个服务，第二个退到备用端口，
    而 OBS 读的还是第一个 —— 用户只看到"管理页怎么和画面不一样"。"""
    import ctypes
    ERROR_ALREADY_EXISTS = 183
    ctypes.windll.kernel32.CreateMutexW.restype = ctypes.c_void_p
    mutex = "Local\\Now-Monitor.single" + (".preview" if paths.STUDIO_PREVIEW else "")
    handle = ctypes.windll.kernel32.CreateMutexW(None, False, mutex)
    return ctypes.windll.kernel32.GetLastError() == ERROR_ALREADY_EXISTS, handle


def setup_stdio():
    """windowed 打包（console=False）双击运行时没有 stdout/stderr（是 None）：
    uvicorn 的日志格式化器会调 sys.stdout.isatty() 直接崩
    （ValueError: Unable to configure formatter 'default'）。
    两个流都落到数据目录的 crash.log（追加）—— 打包版没有控制台，启动失败
    （端口被占、配置坏了）能留下的唯一痕迹就是它；未捕获异常的 traceback 和
    SystemExit 的说明默认也写 sys.stderr，落在同一个文件里。
    带控制台的启动（python -m hwobs、重定向）不受影响。

    H①（加固）：检测与替换用同一个 _no_stream 谓词，杜绝"检测放行、替换却
    只认 None"的裂缝。实测（探针落 crash.log）：PyInstaller 6.22 windowed
    无台启动传的是 None/None，NullWriter 分支属防御性加固，非在案 bug。"""
    def _no_stream(s):
        return s is None or type(s).__name__ == "NullWriter"

    if not _no_stream(sys.stdout) and not _no_stream(sys.stderr):
        return
    log_dir = paths.data_root()
    log_dir.mkdir(parents=True, exist_ok=True)
    log = (log_dir / "crash.log").open("a", buffering=1, encoding="utf-8")
    log.write(f"\n===== {time.strftime('%Y-%m-%d %H:%M:%S')} 启动 =====\n")
    if _no_stream(sys.stdout):
        sys.stdout = log
    if _no_stream(sys.stderr):
        sys.stderr = log


def open_admin(ports):
    """等 HTTP 服务就绪再打开管理页，自动跳过占用端口的其他程序。"""
    for _ in range(30):
        for port in ports:
            conn = HTTPConnection("127.0.0.1", port, timeout=.25)
            try:
                conn.request("GET", "/api/health")
                response = conn.getresponse()
                if (response.getheader("X-Now-Monitor") == "1" and
                        (response.getheader("X-Now-Preview") == "1") == paths.STUDIO_PREVIEW):
                    route = "#/editor" if paths.STUDIO_PREVIEW else ""
                    webbrowser.open(f"http://127.0.0.1:{port}/admin/{route}")
                    return
            except (OSError, HTTPException):
                pass
            finally:
                conn.close()
        time.sleep(.1)


def main():
    setup_stdio()
    running, _keep = already_running()
    if running:
        print("已经有一个 Now Monitor 在跑了。")
        if "--no-open" not in sys.argv:
            open_admin(range(PORT, PORT + 6))
        return
    if paths.STUDIO_PREVIEW and not config.OVERLAY_FILE.exists():
        registry.seed_builtin()
        starter = next((p for p in presets.list_all()
                        if p["source"] == "builtin" and p["id"] == "studio-tide"), None)
        if starter:
            config.save(starter["config"])
    paths.ensure_overlay("monitor")
    port = bind_port()
    print_banner(port)
    if port != PORT:
        print(f"  !! 注意：默认端口 {PORT} 被占用，本次实际用 {port}，OBS 里的 URL 要跟着改")
    if (paths.FROZEN or "--open" in sys.argv) and "--no-open" not in sys.argv:
        threading.Thread(target=open_admin, args=([port],), daemon=True).start()
    app = create_app()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    app.state.uvicorn_server = server    # 管理页的"退出程序"按钮优雅停服用
    server.run()


if __name__ == "__main__":
    main()
