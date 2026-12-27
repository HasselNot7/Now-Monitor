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
from hwobs import components, config, metrics, overlay, paths, presets, profiles, registry, storage
from hwobs.api import MAX_BODY, create_app
from hwobs.sources import aida64, winapi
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
            (presets, "USER_FILE", root / "user_presets.json"),
            (components, "FILE", root / "user_components.json"),
            (registry, "USER_METRICS_FILE", root / "metrics.json"),
            (registry, "_CACHED", None),
            (aida64, "read_sensors", lambda: ({"SCPUUTI": ("CPU", "12")}, 50)),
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
                 {"type": "range", "samples": 30, "metric": "ram.pct"}]
        for i, change in enumerate([{"seconds": 1}, {"size": 0}, {"count": 65}, {"samples": -1}]):
            bad = {**valid[i], **change}
            self.assertEqual(self.request(url, "POST", {"name": "bad", "widgets": [bad]})[0], 400)
        self.assertFalse(components.FILE.exists())
        status, result, _ = self.request(url, "POST", {"name": "new", "widgets": valid})
        self.assertEqual(status, 200, result)
        self.assertEqual(self.request(url)[1]["components"][0]["widgets"], valid)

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


if __name__ == "__main__":
    unittest.main()
