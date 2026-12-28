"""本地图片素材库：支持编辑器直接上传、预览、选择与删除本地图片（零外部依赖）。

文件保存在 overlays/assets/（打包后在 %LOCALAPPDATA%\\Now-Monitor\\overlays\\assets），
通过 /assets/<文件名> 静态访问，OBS 浏览器源直接加载，彻底避免本地路径权限或外链失效。
"""

import base64
import re
import time
import uuid

from . import paths

ASSETS_DIR = paths.data_root() / "overlays" / "assets"
ALLOWED_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
MAX_ASSET_BYTES = 5 * 1024 * 1024  # 5 MiB

_DATA_URL_RE = re.compile(r"^data:image/([a-zA-Z0-9.+-]+);base64,(.+)$", re.DOTALL)
_MIME_TO_EXT = {
    "png": ".png",
    "jpeg": ".jpg",
    "jpg": ".jpg",
    "webp": ".webp",
    "gif": ".gif",
    "svg+xml": ".svg",
}
_SAFE_NAME_RE = re.compile(r"^[A-Za-z0-9_\u4e00-\u9fff.-]{1,120}$")


def _clean_stem(name: str) -> str:
    stem = re.sub(r"[^A-Za-z0-9_\u4e00-\u9fff-]+", "_", name).strip("._-")
    return (stem[:40] or "img")


def resolve_path(name: str):
    """安全解析素材文件路径；非法文件名或越界返回 None。"""
    if not isinstance(name, str) or not _SAFE_NAME_RE.fullmatch(name) or ".." in name or "/" in name or "\\" in name:
        return None
    p = (ASSETS_DIR / name).resolve()
    try:
        p.relative_to(ASSETS_DIR.resolve())
    except ValueError:
        return None
    if p.suffix.lower() not in ALLOWED_EXTS or not p.is_file():
        return None
    return p


def list_all():
    """列出已上传的本地图片素材，按修改时间倒序。"""
    if not ASSETS_DIR.is_dir():
        return []
    items = []
    for p in ASSETS_DIR.iterdir():
        if not p.is_file() or p.suffix.lower() not in ALLOWED_EXTS:
            continue
        st = p.stat()
        items.append({
            "name": p.name,
            "url": f"/assets/{p.name}",
            "size": st.st_size,
            "mtime": round(st.st_mtime, 1),
        })
    items.sort(key=lambda x: x["mtime"], reverse=True)
    return items


def save_data_url(filename: str, data_url: str):
    """解码浏览器传来的 base64 data URL 并落盘。返回 (条目, 错误)。"""
    if not isinstance(data_url, str):
        return None, "缺少图片内容"
    m = _DATA_URL_RE.match(data_url.strip())
    if not m:
        return None, "仅支持 PNG / JPG / WebP / GIF / SVG 图片"
    mime_sub, b64 = m.group(1).lower(), m.group(2)
    ext = _MIME_TO_EXT.get(mime_sub)
    if not ext:
        return None, f"不支持的图片格式：{mime_sub}"
    try:
        raw = base64.b64decode(b64, validate=True)
    except Exception:      # noqa: BLE001
        return None, "图片数据解码失败"
    if not raw or len(raw) > MAX_ASSET_BYTES:
        return None, "图片大小须在 1 B ~ 5 MiB 之间"

    orig = str(filename or "image").rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
    stem = _clean_stem(orig.rsplit(".", 1)[0] if "." in orig else orig)
    unique = f"{stem}_{uuid.uuid4().hex[:6]}{ext}"
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    target = ASSETS_DIR / unique
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_bytes(raw)
    tmp.replace(target)
    return {
        "name": unique,
        "url": f"/assets/{unique}",
        "size": len(raw),
        "mtime": round(time.time(), 1),
    }, None


def remove(name: str):
    p = resolve_path(name)
    if p is None:
        return False
    p.unlink()
    return True
