"""单实例内串行化读改写，临时文件与目标同目录，替换失败时清理。"""

import json
import os
import tempfile
from functools import wraps
from threading import RLock

lock = RLock()


def serialized(fn):
    @wraps(fn)
    def guarded(*args, **kwargs):
        with lock:
            return fn(*args, **kwargs)
    return guarded


def atomic_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(content, str):
        content = content.encode("utf-8")
    tmp = tempfile.NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False)
    try:
        with tmp:
            tmp.write(content)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp.name, path)
    finally:
        if os.path.exists(tmp.name):
            os.unlink(tmp.name)


def write_json(path, data):
    atomic_write(path, json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2) + "\n")


def revision(path):
    try:
        stat = path.stat()
    except FileNotFoundError:
        return "missing"
    return f"{stat.st_mtime_ns:x}-{stat.st_size:x}"
