"""所有浏览器共享同一帧。在内存中只保留一分钟总览曲线。"""

import asyncio
import logging
import time
from collections import deque
from contextlib import asynccontextmanager, suppress

from fastapi.concurrency import run_in_threadpool

from . import config, overlay, registry, storage

DEFAULT_INTERVAL_MS = 1000
MIN_INTERVAL_MS = 200
MAX_INTERVAL_MS = 10000


class Monitor:
    def __init__(self):
        self.latest = None
        self.history = deque(maxlen=60)
        self._rev = None
        self._interval_sec = DEFAULT_INTERVAL_MS / 1000.0
        self._loop = None
        self._wake = None
        self._subscribers = set()

    def subscribe(self):
        q = asyncio.Queue(maxsize=4)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q):
        self._subscribers.discard(q)

    def interval_sec(self):
        rev = storage.revision(config.OVERLAY_FILE)
        if rev != self._rev:
            self._rev = rev
            try:
                with storage.lock:
                    raw = (config.read().get("canvas") or {}).get("interval")
            except Exception:
                raw = None
            if isinstance(raw, int) and not isinstance(raw, bool):
                ms = max(MIN_INTERVAL_MS, min(MAX_INTERVAL_MS, raw))
            else:
                ms = DEFAULT_INTERVAL_MS
            self._interval_sec = ms / 1000.0
        return self._interval_sec

    def wake(self):
        """配置保存或回滚后立即唤醒采集循环，新采样间隔即时生效。"""
        self._rev = None
        if self._loop and self._wake:
            with suppress(RuntimeError):
                self._loop.call_soon_threadsafe(self._wake.set)

    def sample(self):
        with storage.lock:
            return {**overlay.snapshot(),
                    "layout_revision": storage.revision(config.OVERLAY_FILE),
                    "metrics_revision": storage.revision(registry.USER_METRICS_FILE)}

    def publish(self, frame):
        self.latest = frame
        f = frame or {}
        self.history.append({
            "ts": f.get("ts", time.time()),
            "cpu": f.get("cpu", {}).get("usage"),
            "gpu": f.get("gpu", {}).get("usage"),
            "ram": f.get("ram", {}).get("pct"),
            "down": f.get("net", {}).get("down_mbps"),
        })
        if frame is not None and self._subscribers:
            for q in tuple(self._subscribers):
                if q.full():
                    with suppress(asyncio.QueueEmpty):
                        q.get_nowait()
                with suppress(asyncio.QueueFull):
                    q.put_nowait(frame)

    async def run(self, ready):
        self._loop = asyncio.get_running_loop()
        self._wake = asyncio.Event()
        while True:
            start = time.monotonic()
            try:
                self.publish(await run_in_threadpool(self.sample))
            except Exception:
                if self.latest is not None or not self.history:
                    logging.exception("硬件采样失败，将自动重试")
                self.publish(None)
            ready.set()
            wait = max(0.0, self.interval_sec() - (time.monotonic() - start))
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=wait)
                self._wake.clear()
            except asyncio.TimeoutError:
                pass


@asynccontextmanager
async def lifespan(app):
    monitor = Monitor()
    app.state.monitor = monitor
    ready = asyncio.Event()
    task = asyncio.create_task(monitor.run(ready))
    try:
        await ready.wait()
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
