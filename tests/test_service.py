"""通过本机随机端口测试真实 HTTP 层。文件和采样器均隔离。"""

import json
import socket
import sys
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hwobs import assets, components, config, metrics, overlay, paths, presets, profiles, registry, sources_cfg, storage, themes
from hwobs.api import MAX_BODY, create_app
from hwobs.sources import aida64, hwinfo, nvml, winapi
from hwobs.telemetry import Monitor


class ServiceTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        for obj, key, value in [
            (config, "OVERLAY_FILE", root / "monitor.json"),
            (profiles, "PROFILES_DIR", root / "profiles"),
            (profiles, "ACTIVE_FILE", root / "profiles/.active"),
            (assets, "ASSETS_DIR", root / "assets"),
            (themes, "USER_THEMES_FILE", root / "user_themes.json"),
            (sources_cfg, "SOURCES_FILE", root / "sources.json"),
            (presets, "USER_FILE", root / "user_presets.json"),
            (components, "FILE", root / "user_components.json"),
            (registry, "USER_METRICS_FILE", root / "metrics.json"),
            (registry, "_CACHED", None),
            (aida64, "read_sensors", lambda: ({"SCPUUTI": ("CPU", "12")}, 50)),
            (hwinfo, "read_raw_sensors", lambda: None),
            (hwinfo, "read_metrics", lambda: {}),
            (nvml, "read_gpu", lambda: {}),
            (winapi, "windows_ram", lambda: (4, 16, 25)),
            (winapi, "start_net_sampler", lambda: None),
        ]:
            change = patch.object(obj, key, value)
            change.start()
            self.addCleanup(change.stop)

        storage.write_json(config.OVERLAY_FILE, paths.EMPTY_LAYOUT)
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        self.port = sock.getsockname()[1]
        self.addCleanup(sock.close)
        server = uvicorn.Server(uvicorn.Config(create_app(), log_level="error"))
        thread = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 4)
        self.addCleanup(setattr, server, "should_exit", True)
        for _ in range(200):
            if server.started:
                break
            time.sleep(.01)
        self.assertTrue(server.started)

    def request(self, path, method="GET", data=None, headers=None):
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            if isinstance(data, dict):
                data = json.dumps(data).encode()
            conn.request(method, path, data, headers or {})
            response = conn.getresponse()
            return response.status, json.loads(response.read()), response.headers
        finally:
            conn.close()

    def test_bad_requests_never_replace_layout(self):
        original = config.OVERLAY_FILE.read_bytes()
        for body in (b"null", b"[]", b'{"v":NaN}', b'{"v":1e500}', b"[" * 2000,
                     b" " * (MAX_BODY + 1), {**paths.EMPTY_LAYOUT, "widgets": [None]},
                     {**paths.EMPTY_LAYOUT, "prompt": "invalid"}):
            status, result, _ = self.request("/api/config", "PUT", body)
            self.assertEqual(status, 400)
            self.assertTrue(result["errors"])
        status, _, _ = self.request("/api/config/rollback", "POST", {}, {"Origin": "https://example.org"})
        self.assertEqual(status, 403)
        self.assertEqual(original, config.OVERLAY_FILE.read_bytes())

    def test_concurrent_edits_and_reversible_rollback(self):
        _, original, headers = self.request("/overlay.json")
        def save(name):
            return self.request("/api/config", "PUT", {**original, "name": name},
                                {"If-Match": headers["ETag"]})[0]
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sorted(pool.map(save, ["A", "B"])), [200, 412])
        published = config.read()
        self.assertIn(published["name"], ("A", "B"))
        for expected in [original, published]:
            self.assertEqual(self.request("/api/config/rollback", "POST", {})[0], 200)
            self.assertEqual(config.read(), expected)
        config.OVERLAY_FILE.with_suffix(".json.bak").write_bytes(b"{")
        self.assertEqual(self.request("/api/config/rollback", "POST", {})[0], 409)
        self.assertEqual(config.read(), published)

    def test_templates_dependencies_and_profiles(self):
        self.request("/api/metrics/preset", "POST", {})
        items = presets.list_all()
        self.assertGreaterEqual(len(items), 8)
        for item in items:
            self.assertEqual(self.request("/api/config", "PUT", item["config"])[0], 200)
        for metric in ["cpu_usage", "gpu_mem_free"]:
            self.assertEqual(self.request("/api/metrics/custom?id=" + metric, "DELETE")[0], 409)
        name = {"name": "Scene A"}
        self.assertEqual(self.request("/api/profiles", "POST", name)[0], 200)
        self.assertEqual(self.request("/api/profiles", "POST", name)[0], 400)
        self.request("/api/config", "PUT", paths.EMPTY_LAYOUT)
        self.assertTrue(self.request("/api/profiles/activate", "POST", name)[1]["activated"])
        self.assertEqual(config.read(), items[-1]["config"])

    def test_studio_catalog_and_conditions(self):
        self.request("/api/metrics/preset", "POST", {})
        meta = self.request("/api/widgets/meta")[1]
        kinds = {"liquid", "needle", "fan", "ticker", "seven", "orbit",
                 "cores", "spectrum", "radar", "rings"}
        self.assertEqual(set(meta["order"]), set(meta["widgets"]))
        self.assertEqual(len(meta["order"]), len(set(meta["order"])))
        self.assertTrue(kinds <= set(meta["order"]))
        studio = [p for p in presets.list_all() if p["id"].startswith("studio-")]
        self.assertGreaterEqual(len(studio), 32)
        self.assertEqual(len({p["id"] for p in studio}), len(studio))
        self.assertTrue(kinds <= {w["type"] for p in studio for w in p["config"]["widgets"]})
        for p in studio:
            self.assertIn(p["config"]["canvas"]["theme"], meta["themes"])
            report = config.validate(p["config"])
            self.assertFalse(report["errors"] or report["warnings"], (p["id"], report))

        canvas = {"w": 500, "h": 200, "font": "Inter", "motion": 450, "fps": 30, "radius": 16}
        trigger = {"metric": "gpu.temp", "op": ">=", "value": 85, "effect": "pulse", "color": "#FF8833"}
        ticker = {"type": "ticker", "text": "{time} / {cpu.usage}", "rules": [trigger]}
        cfg = {"version": 2, "canvas": canvas, "widgets": [ticker]}
        rep = config.validate(cfg)
        self.assertTrue(rep["ok"], rep["errors"])
        self.assertEqual(set(rep["referenced"]), {"cpu.usage", "gpu.temp"})
        self.assertEqual(self.request("/api/config", "PUT", cfg)[0], 200)
        self.assertEqual(self.request("/overlay.json")[1], cfg)
        for change in ({"fps": False}, {"fps": 120}, {"motion": -1}, {"radius": 999},
                       {"font": "url(test)"}):
            invalid = {**cfg, "canvas": {**canvas, **change}}
            self.assertEqual(self.request("/api/config", "PUT", invalid)[0], 400)
        for change in ({"rules": "bad"}, {"rules": [trigger]*17}, {"rules": [{"metric": ""}]},
                       {"rules": [{**trigger, "effect": "unknown"}]},
                       {"rules": [{**trigger, "metric": "cpu.unknown"}]},
                       {"rules": [{**trigger, "color": "bad"}]},
                       {"type": "cores", "columns": -1},
                       {"type": "radar", "metrics": [{"metric": "cpu.usage"}]*2},
                       {"type": "rings", "metrics": [1, 2]},
                       {"type": "seven", "metric": "gpu.temp", "decimals": 8}):
            invalid = {**cfg, "widgets": [{**ticker, **change}]}
            self.assertEqual(self.request("/api/config", "PUT", invalid)[0], 400, change)
        self.assertEqual(self.request("/overlay.json")[1], cfg)

    def test_core_usage_deltas(self):
        readings = iter([[(50, 100), (100, 100)], [(100, 200), (100, 200)],
                         [(100, 200), (200, 300)], [(30, 60)]])
        with patch.object(winapi, "_previous_times", []), patch.object(
                winapi, "_processor_times", side_effect=lambda: next(readings)):
            self.assertEqual(winapi.core_usage(), [None, None])
            self.assertEqual(winapi.core_usage(), [50, 100])
            self.assertEqual(winapi.core_usage(), [None, 0])
            self.assertEqual(winapi.core_usage(), [None])

    def test_template_import_and_metric_preflight(self):
        url = "/api/layout/presets"
        widget = {"type": "trend", "x": 0, "y": 0, "metric": "cpu.usage"}
        legacy = {"version": 1, "canvas": {"mode": "free", "w": 360, "h": 160},
                  "rows": [widget]}
        report = self.request("/api/layout-check", "POST", legacy)[1]
        self.assertFalse(report["ok"])
        self.assertTrue(report["can_seed"])
        status, result, _ = self.request(url, "POST", {"name": "legacy", "config": legacy})
        self.assertEqual(status, 200, result)
        entry = result["entry"]
        self.assertEqual(entry["config"]["widgets"], [widget])
        self.assertNotIn("rows", entry["config"])
        self.assertEqual(entry["config"]["version"], 2)
        for change in ({"metric": "custom.missing"}, {"w": 0}, {"group": []}, {"samples": -1}):
            invalid = {**legacy, "rows": [{**widget, **change}]}
            self.assertEqual(self.request(url, "POST", {"name": "bad", "config": invalid})[0], 400)
        self.assertEqual(registry.load()["metrics"], [])
        self.assertEqual(config.read()["widgets"], [])
        self.assertEqual(len([p for p in presets.list_all() if p["source"] == "user"]), 1)
        self.assertEqual(self.request(url + "?id=strip", "DELETE")[0], 404)
        self.assertEqual(self.request(url + "?id=" + entry["id"], "DELETE")[0], 200)

    def test_widget_components_validate_and_roundtrip(self):
        self.request("/api/metrics/preset", "POST", {})
        url = "/api/layout/components"
        valid = [{"type": "clock", "seconds": False},
                 {"type": "trend", "metric": "cpu.usage"},
                 {"type": "segments", "count": 6, "metric": "gpu.usage"},
                 {"type": "range", "samples": 30, "metric": "ram.pct"},
                 {"type": "frame", "title": "CPU", "stroke": 2},
                 {"type": "matrix", "metric": "cpu.usage", "mode": "heat", "pitch": 3},
                 {"type": "meter", "metric": "gpu.temp", "ceiling": 110, "style": {"middle": "#ffaa00"}}]
        for i, change in enumerate([{"seconds": 1}, {"size": 0}, {"count": 65}, {"samples": -1},
                                    {"stroke": 0}, {"mode": "invalid"}, {"pivot": 100}]):
            bad = {**valid[i], **change}
            self.assertEqual(self.request(url, "POST", {"name": "bad", "widgets": [bad]})[0], 400)
        self.assertFalse(components.FILE.exists())
        status, result, _ = self.request(url, "POST", {"name": "new", "widgets": valid})
        self.assertEqual(status, 200, result)
        self.assertEqual(self.request(url)[1]["components"][0]["widgets"], valid)

    def test_text_formats_and_solid_panels(self):
        self.request("/api/metrics/preset", "POST", {})
        fmt = {"value1": {"font": "Inter", "size": 28, "weight": 800, "spacing": 2},
               "unit1": {"size": 12, "italic": True, "color": "#ffaa00"}}
        w = {"type": "range", "x": 10, "y": 10, "metric": "cpu.usage", "typography": fmt}
        cfg = {"version": 2, "canvas": {"mode": "free", "w": 720, "h": 300}, "widgets": [w]}
        status, result, _ = self.request("/api/config", "PUT", cfg)
        self.assertEqual(status, 200, result)
        self.assertEqual(config.read()["widgets"][0]["typography"], fmt)
        for invalid in ({"size": 0}, {"weight": 901}, {"font": "a;b"}, {"italic": 1}, {"spacing": -20}):
            w["typography"] = {"label": invalid}
            self.assertFalse(self.request("/api/layout-check", "POST", cfg)[1]["ok"])
        for preset in presets.list_all():
            if preset["source"] == "builtin":
                for widget in preset["config"]["widgets"]:
                    self.assertNotIn(widget.get("finish"), ("halo", "glass", "grid"))

    def test_overlay_labels_and_script_dependencies(self):
        self.request("/api/metrics/preset", "POST", {})
        language = {"language": "en", "mode": "free", "w": 640, "h": 240}
        snippet = """<b>{cpu.temp}</b><style>b{color:red}</style>
        <script>
          const {root} = HWOB;
          HWOB.get('cpu.usage');
          HWOB.text("gpu.temp");
          HWOB.history('net.down_mbps', 60);
        </script>"""
        nodes = [
            {"type": "range", "x": 0, "y": 0, "metric": "ram.pct", "language": "zh"},
            {"type": "clock", "x": 0, "y": 50, "language": "auto"},
            {"type": "html", "x": 0, "y": 130, "html": snippet},
        ]
        cfg = {"version": 2, "canvas": language, "widgets": nodes}
        report = self.request("/api/layout-check", "POST", cfg)[1]
        self.assertTrue(report["ok"], report["errors"])
        self.assertEqual(set(report["referenced"]),
                         {"ram.pct", "cpu.temp", "cpu.usage", "gpu.temp", "net.down_mbps"})
        self.assertEqual(self.request("/api/config", "PUT", cfg)[0], 200)
        self.assertEqual(self.request("/overlay.json")[1], cfg)
        for obj in [language, *nodes[:2]]:
            old = obj["language"]
            obj["language"] = "invalid"
            self.assertEqual(self.request("/api/config", "PUT", cfg)[0], 400)
            obj["language"] = old
        self.assertEqual(self.request("/overlay.json")[1], cfg)

    def test_sampling_and_history(self):
        _, data, headers = self.request("/api/monitor")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(data["history"][-1]["ts"], data["hw"]["ts"])
        self.assertEqual(self.request("/hw.json")[1]["layout_revision"],
                         self.request("/api/runtime")[1]["layout_revision"])
        self.assertIsNone(self.request("/api/runtime?preview=1")[1]["layout"])
        monitor = Monitor()
        for i in range(70):
            monitor.publish({"ts": i, "cpu": {"usage": i}})
        monitor.publish(None)
        self.assertEqual(len(monitor.history), 60)
        self.assertIsNone(monitor.history[-1]["cpu"])
        self.assertEqual(monitor.history[0]["cpu"], 11)

    def test_custom_first_and_fallback(self):
        registry.save_custom({"sensor_id": "SCPUUTI", "name": "CPU"})
        self.assertEqual(len(registry.load()["metrics"]), 1)
        registry.seed_builtin()
        with patch.object(aida64, "read_sensors", return_value=(None, 0)):
            hw = overlay.snapshot()
            self.assertTrue(hw["degraded"])
            self.assertEqual(hw["ram"]["pct"], 25)
            self.assertEqual(hw["sources"]["ram_pct"], "winapi:memory")
        self.assertEqual(metrics.pick({"a": ("", "--"), "b": ("", "0")}, ["a", "b"]), ("b", 0))

    def test_failed_write_cleans_temp(self):
        before = config.read()
        with patch.object(storage.os, "replace", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                storage.write_json(config.OVERLAY_FILE, {})
        self.assertFalse(list(config.OVERLAY_FILE.parent.glob("*.tmp")))
        self.assertEqual(config.read(), before)

    def test_profile_urls_custom_themes_assets_sse_and_multisource(self):
        # 1) 按档位独立 OBS URL
        self.request("/api/metrics/preset", "POST", {})
        custom_cfg = {
            "version": 2,
            "name": "game",
            "canvas": {"w": 640, "h": 180, "mode": "free", "theme": "onedark"},
            "widgets": [
                {"type": "range", "x": 10, "y": 10, "metric": "cpu.usage", "scope": "session"},
                {"type": "stat", "x": 10, "y": 80, "metric": "gpu.temp", "show_peak": True},
                {"type": "alertbar", "x": 180, "y": 80, "show_history": True},
            ],
        }
        self.assertEqual(self.request("/api/config", "PUT", custom_cfg)[0], 200)
        self.assertEqual(self.request("/api/profiles", "POST", {"name": "GameHUD"})[0], 200)
        self.assertEqual(self.request("/api/config", "PUT", paths.EMPTY_LAYOUT)[0], 200)
        st, prof_cfg, _ = self.request("/overlay.json?profile=GameHUD")
        self.assertEqual(st, 200)
        self.assertEqual(prof_cfg, custom_cfg)
        st, rt, _ = self.request("/api/runtime?profile=GameHUD")
        self.assertEqual(st, 200)
        self.assertEqual(rt["layout"], custom_cfg)
        self.assertEqual(self.request("/overlay.json?profile=Missing")[0], 404)

        # 2) 用户自定义主题持久化
        st, saved_theme, _ = self.request("/api/themes/custom", "POST", {
            "label": "我的暗紫",
            "vars": {"bg": "#181622", "bar_fill": "#c678dd", "text": "#f1f0f5"},
        })
        self.assertEqual(st, 200)
        tid = saved_theme["id"]
        self.assertIn(tid, self.request("/api/widgets/meta")[1]["themes"])
        self.assertEqual(self.request("/api/themes/custom?id=onedark", "DELETE")[0], 404)
        self.assertEqual(self.request(f"/api/themes/custom?id={tid}", "DELETE")[0], 200)
        self.assertNotIn(tid, self.request("/api/widgets/meta")[1]["themes"])

        # 3) 本地图片上传、列出、访问、删除
        png_1x1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=="
        st, up, _ = self.request("/api/assets", "POST", {"name": "logo.png", "data": png_1x1})
        self.assertEqual(st, 200)
        fname = up["entry"]["name"]
        self.assertTrue(any(a["name"] == fname for a in self.request("/api/assets")[1]["assets"]))
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", f"/assets/{fname}")
            resp = conn.getresponse()
            self.assertEqual(resp.status, 200)
            self.assertGreater(len(resp.read()), 20)
        finally:
            conn.close()
        self.assertEqual(self.request(f"/api/assets?name={fname}", "DELETE")[0], 200)
        self.assertEqual(self.request("/api/assets", "POST", {"name": "x.exe", "data": "bad"})[0], 400)

        # 4) SSE 实时流推送
        conn = HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request("GET", "/api/stream")
            resp = conn.getresponse()
            self.assertEqual(resp.status, 200)
            self.assertIn("text/event-stream", resp.headers.get("Content-Type", ""))
            line = resp.readline().decode("utf-8")
            self.assertTrue(line.startswith("data: "), line)
            frame = json.loads(line[6:])
            self.assertTrue(frame["ok"])
        finally:
            conn.close()

        # 5) 多数据源兜底（HWiNFO64 + NVML）
        with patch.object(aida64, "read_sensors", return_value=(None, 0)), \
             patch.object(hwinfo, "read_metrics", return_value={"cpu_temp": (62.0, "hwinfo:CPU Package")}), \
             patch.object(nvml, "read_gpu", return_value={
                 "gpu_temp": (58.0, "nvml:gpu0"),
                 "gpu_mem_used": (4096.0, "nvml:gpu0"),
                 "gpu_mem_free": (8192.0, "nvml:gpu0"),
             }):
            hw = overlay.snapshot()
            self.assertEqual(hw["cpu"]["temp"], 62.0)
            self.assertEqual(hw["sources"]["cpu_temp"], "hwinfo:CPU Package")
            self.assertEqual(hw["gpu"]["temp"], 58.0)
            self.assertEqual(hw["gpu"]["mem_total_mb"], 12288.0)
            self.assertIn("HWiNFO64", hw["active_sources"])
            self.assertIn("NVML", hw["active_sources"])

        # 6) 数据源优先级调整 + HWiNFO 自定义传感器注册与读取
        st, sc = self.request("/api/sources")[:2]
        self.assertEqual(st, 200)
        self.assertEqual(sc["order"], ["aida64", "hwinfo", "nvml", "winapi"])
        self.assertEqual(self.request("/api/sources", "PUT", {
            "order": ["nvml", "hwinfo", "aida64", "winapi"],
            "disabled": [],
        })[0], 200)
        # 不能禁用全部数据源
        self.assertEqual(self.request("/api/sources", "PUT", {
            "order": ["aida64", "hwinfo", "nvml", "winapi"],
            "disabled": ["aida64", "hwinfo", "nvml", "winapi"],
        })[0], 400)
        # NVML 排在 AIDA64 之前时，NVML 优先于 AIDA64 生效
        with patch.object(aida64, "read_sensors", return_value=({"TGPU1": ("GPU", "70")}, 60)), \
             patch.object(nvml, "read_gpu", return_value={"gpu_temp": (55.0, "nvml:gpu0")}):
            hw_prio = overlay.snapshot()
            self.assertEqual(hw_prio["gpu"]["temp"], 55.0)
            self.assertEqual(hw_prio["sources"]["gpu_temp"], "nvml:gpu0")

        # 注册 HWiNFO64 自定义传感器并实时解析
        sample_raw = [{"id": "VRM MOS", "label": "VRM 供电温度", "value": 47.5, "unit": "°C", "type": 1}]
        with patch.object(hwinfo, "read_raw_sensors", return_value=sample_raw):
            st, unk, _ = self.request("/api/sensors/unknown")
            self.assertEqual(st, 200)
            self.assertTrue(any(u["id"] == "VRM MOS" and u["provider"] == "hwinfo" for u in unk["unknown"]))
            st, added, _ = self.request("/api/metrics/custom", "POST", {
                "sensor_id": "VRM MOS", "name": "VRM 温度", "unit": "°C", "digits": 1,
                "na_zero": False, "provider": "hwinfo",
            })
            self.assertEqual(st, 200, added)
            hw_custom = overlay.snapshot()
            self.assertEqual(hw_custom["custom"]["hw_vrm_mos"], 47.5)
            self.assertEqual(hw_custom["sources"]["custom_hw_vrm_mos"], "hwinfo:VRM 供电温度")

        # 7) 公式运算自定义指标：安全校验、试算、实时求值与依赖删除保护
        # 拒绝不安全表达式与未注册指标
        self.assertEqual(self.request("/api/metrics/custom", "POST", {
            "provider": "formula", "name": "恶意测试", "expr": "__import__('os').system('echo')",
            "unit": "", "digits": 0,
        })[0], 400)
        self.assertEqual(self.request("/api/metrics/custom", "POST", {
            "provider": "formula", "name": "未知引用", "expr": "{cpu.nonexistent} + 1",
            "unit": "", "digits": 0,
        })[0], 400)
        # 合法公式试算与注册
        st, prev, _ = self.request("/api/metrics/formula/preview", "POST", {
            "expr": "max({cpu.usage}, {ram.pct}) + 10",
        })
        self.assertEqual(st, 200)
        self.assertTrue(prev["ok"])
        st, created, _ = self.request("/api/metrics/custom", "POST", {
            "provider": "formula",
            "name": "综合功耗",
            "out_key": "total_power",
            "expr": "{cpu.power_w} + {gpu.power_w}",
            "unit": "W",
            "digits": 1,
            "warn_op": ">=",
            "warn_value": 300,
        })
        self.assertEqual(st, 200, created)
        calc_entry = created["entry"]
        self.assertEqual(calc_entry["out"], "custom.total_power")
        self.assertEqual(calc_entry["warn"], {"op": ">=", "value": 300.0})
        # 路径重名与非法路径名应拒绝（400）
        self.assertEqual(self.request("/api/metrics/custom", "POST", {
            "provider": "formula", "name": "重复路径", "out_key": "total_power",
            "expr": "{cpu.power_w}", "unit": "W", "digits": 0,
        })[0], 400)
        self.assertEqual(self.request("/api/metrics/custom", "POST", {
            "provider": "formula", "name": "非法路径", "out_key": "123bad!",
            "expr": "{cpu.power_w}", "unit": "W", "digits": 0,
        })[0], 400)
        # 二次派生公式引用 {custom.total_power}
        st, derived, _ = self.request("/api/metrics/custom", "POST", {
            "provider": "formula", "name": "双倍功耗", "out_key": "double_power",
            "expr": "{custom.total_power} * 2", "unit": "W", "digits": 0,
        })
        self.assertEqual(st, 200, derived)
        # 依赖它的 cpu_power 不能直接删除（409）
        self.assertEqual(self.request("/api/metrics/custom?id=cpu_power", "DELETE")[0], 409)
        with patch.object(aida64, "read_sensors", return_value=(
                {"PCPUPKG": ("CPU Pkg", "65.5"), "PGPU1": ("GPU Power", "184.5")}, 90)):
            hw_calc = overlay.snapshot()
            self.assertEqual(hw_calc["custom"]["total_power"], 250.0)
            self.assertEqual(hw_calc["custom"]["double_power"], 500.0)
            self.assertTrue(hw_calc["sources"][calc_entry["id"]].startswith("formula:"))
        # 原地编辑公式、名称并重命名路径（联动更新派生公式引用）
        st, upd, _ = self.request("/api/metrics/custom", "PUT", {
            "id": calc_entry["id"],
            "name": "总功耗",
            "out_key": "sys_power",
            "expr": "{cpu.power_w} + {gpu.power_w} + 50",
            "unit": "W",
            "digits": 0,
            "warn_op": ">=",
            "warn_value": 400,
        })
        self.assertEqual(st, 200, upd)
        self.assertEqual(upd["entry"]["out"], "custom.sys_power")
        with patch.object(aida64, "read_sensors", return_value=(
                {"PCPUPKG": ("CPU Pkg", "65"), "PGPU1": ("GPU Power", "185")}, 90)):
            hw_upd = overlay.snapshot()
            self.assertEqual(hw_upd["custom"]["sys_power"], 300.0)
            self.assertEqual(hw_upd["custom"]["double_power"], 600.0)


if __name__ == "__main__":
    unittest.main()
