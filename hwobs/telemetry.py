"""所有浏览器共享同一帧。在内存中只保留一分钟总览曲线。"""

import asyncio
import logging
import time
from collections import deque
from contextlib import asynccontextmanager, suppress

from fastapi.concurrency import run_in_threadpool

from . import config, overlay, registry, storage


class Monitor:
    def __init__(self):
        self.latest = None
        self.history = deque(maxlen=60)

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

    async def run(self, ready):
        while True:
            start = time.monotonic()
            try:
                self.publish(await run_in_threadpool(self.sample))
            except Exception:
                if self.latest is not None or not self.history:
                    logging.exception("硬件采样失败，将自动重试")
                self.publish(None)
            ready.set()
            await asyncio.sleep(max(0, 1 - (time.monotonic() - start)))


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
