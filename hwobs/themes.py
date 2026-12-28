"""内置配色主题：全局唯一的一份，渲染器与 /api/widgets/meta 都从这里拿。

vars 的键不带 `--` 前缀，monitor.html 里有 KEYMAP 负责映射到 CSS 变量；
用户在 canvas.theme 里写自定义色板时也用这套键。没列出的键回退到
monitor.html :root 里的内置值（Nord Console），所以 partial 覆盖是合法的。
"""

THEMES = {
    "btop": {
        "label": "终端暗墨",
        "vars": {
            "bg": "#1e2127",
            "surface": "#23272e",
            "text": "#d5dae2",
            "label": "#d8b36a",
            "chip": "#61afef",
            "dim": "#525a6a",
            "subtext": "#3f4654",
            "bar_bg": "#323742",
            "bar_fill": "#8eb87a",
            "high": "#d9686f",
            "prompt_user": "#d8b36a",
            "prompt_symbol": "#61afef",
        },
    },
    "onedark": {
        "label": "One Dark",
        "vars": {
            "bg": "#21252b",
            "surface": "#282c34",
            "text": "#dcdfe4",
            "label": "#e5c07b",
            "chip": "#61afef",
            "dim": "#7f848e",
            "subtext": "#5c6370",
            "bar_bg": "#383e4a",
            "bar_fill": "#98c379",
            "high": "#e06c75",
            "prompt_user": "#d19a66",
            "prompt_symbol": "#61afef",
        },
    },
    "nord-console": {
        "label": "Nord 控制台（默认）",
        "vars": {
            "bg": "#1b1d24",
            "text": "#eceff4",
            "label": "#ebcb8b",
            "chip": "#8fbcbb",
            "dim": "#cdd6e4",
            "subtext": "#4c566a",
            "bar_bg": "#2e3440",
            "bar_fill": "#a3be8c",
            "high": "#bf616a",
            "prompt_user": "#d08770",
            "prompt_symbol": "#81a1c1",
        },
    },
    "pure-white": {
        "label": "纯白（浅色叠加）",
        "vars": {
            "bg": "#f3f4f6",
            "text": "#1f2933",
            "label": "#b45309",
            "chip": "#0f766e",
            "dim": "#64748b",
            "subtext": "#d8dee7",
            "bar_bg": "#dde3ec",
            "bar_fill": "#16a34a",
            "high": "#dc2626",
            "prompt_user": "#c2410c",
            "prompt_symbol": "#2563eb",
        },
    },
    "mono": {
        "label": "黑白",
        "vars": {
            "bg": "#0b0b0d",
            "text": "#fafafa",
            "label": "#a1a1aa",
            "chip": "#d4d4d8",
            "dim": "#a1a1aa",
            "subtext": "#3f3f46",
            "bar_bg": "#27272a",
            "bar_fill": "#e4e4e7",
            "high": "#ef4444",
            "prompt_user": "#71717a",
            "prompt_symbol": "#52525b",
        },
    },
    "matcha": {
        "label": "抹茶",
        "vars": {
            "bg": "#141a14",
            "text": "#e6efe2",
            "label": "#c9d97e",
            "chip": "#9ccfa3",
            "dim": "#a8b89f",
            "subtext": "#2c362b",
            "bar_bg": "#263127",
            "bar_fill": "#8fbc6e",
            "high": "#d96c5f",
            "prompt_user": "#cf8a5b",
            "prompt_symbol": "#86b3a0",
        },
    },
    "graphite": {
        "label": "石墨终端",
        "vars": {
            "bg": "#272b34", "text": "#d2d8e2", "label": "#79bfff",
            "chip": "#e9c46a", "dim": "#626f83", "subtext": "#626f83",
            "bar_bg": "#626f83", "bar_fill": "#a3cc78", "high": "#f26e73",
            "prompt_user": "#e9c46a", "prompt_symbol": "#79bfff",
        },
    },
    "lagoon": {
        "label": "深海荧光",
        "vars": {
            "bg": "#081523", "text": "#e3f6ff", "label": "#80dcff",
            "chip": "#48b7ff", "dim": "#294866", "subtext": "#294866",
            "bar_bg": "#294866", "bar_fill": "#4ae3c2", "high": "#9981ff",
            "prompt_user": "#48b7ff", "prompt_symbol": "#80dcff",
        },
    },
    "amber": {
        "label": "琥珀显示器",
        "vars": {
            "bg": "#19150f", "text": "#f9e6c0", "label": "#f1ad52",
            "chip": "#f5be62", "dim": "#604d32", "subtext": "#604d32",
            "bar_bg": "#604d32", "bar_fill": "#cf9136", "high": "#fff1ae",
            "prompt_user": "#f5be62", "prompt_symbol": "#f1ad52",
        },
    },
    "paper": {
        "label": "雾白蓝图",
        "vars": {
            "bg": "#f0f4fb", "text": "#152947", "label": "#2853b5",
            "chip": "#4278ef", "dim": "#b9c9e0", "subtext": "#b9c9e0",
            "bar_bg": "#b9c9e0", "bar_fill": "#1a9997", "high": "#c2417d",
            "prompt_user": "#4278ef", "prompt_symbol": "#2853b5",
        },
    },
    "abyss": {
        "label": "潮汐蓝",
        "vars": {
            "bg": "#081323", "surface": "#10243a", "text": "#e5f6ff", "label": "#79c7ff",
            "chip": "#b697ff", "dim": "#87a7be", "subtext": "#87a7be",
            "bar_bg": "#233f5c", "bar_fill": "#48e7cf", "high": "#ff777b",
            "prompt_user": "#b697ff", "prompt_symbol": "#79c7ff",
        },
    },
    "circuit": {
        "label": "赛道红",
        "vars": {
            "bg": "#101012", "surface": "#1c1d21", "text": "#f5f3eb", "label": "#f7c965",
            "chip": "#88c5ee", "dim": "#959698", "subtext": "#959698",
            "bar_bg": "#36373b", "bar_fill": "#ff6348", "high": "#ff3651",
            "prompt_user": "#88c5ee", "prompt_symbol": "#f7c965",
        },
    },
    "plasma": {
        "label": "电光紫",
        "vars": {
            "bg": "#100c20", "surface": "#211833", "text": "#f8f3ff", "label": "#bf96ff",
            "chip": "#f7c176", "dim": "#b2a6c6", "subtext": "#b2a6c6",
            "bar_bg": "#392d54", "bar_fill": "#64edeb", "high": "#ff67b2",
            "prompt_user": "#f7c176", "prompt_symbol": "#bf96ff",
        },
    },
    "sage": {
        "label": "薄荷白",
        "vars": {
            "bg": "#e6efe9", "surface": "#f9fcf8", "text": "#173f32", "label": "#216858",
            "chip": "#955a24", "dim": "#42655c", "subtext": "#42655c",
            "bar_bg": "#d8e8de", "bar_fill": "#34aa7e", "high": "#d45439",
            "prompt_user": "#955a24", "prompt_symbol": "#216858",
        },
    },
    "polar": {
        "label": "极光玻璃",
        "vars": {
            "bg": "#111b2e", "surface": "#243451", "text": "#f5faff", "label": "#9ac9ff",
            "chip": "#f3c8ff", "dim": "#b0c4e4", "subtext": "#b0c4e4",
            "bar_bg": "#425576", "bar_fill": "#83efd9", "high": "#ff91ad",
            "prompt_user": "#f3c8ff", "prompt_symbol": "#9ac9ff",
        },
    },
    "ember": {
        "label": "辉光橙",
        "vars": {
            "bg": "#100e0c", "surface": "#211913", "text": "#fff1c6", "label": "#f9cb73",
            "chip": "#b2cf79", "dim": "#ba996b", "subtext": "#ba996b",
            "bar_bg": "#482919", "bar_fill": "#ff8939", "high": "#ff564e",
            "prompt_user": "#b2cf79", "prompt_symbol": "#f9cb73",
        },
    },
    "ink": {
        "label": "墨黑单色",
        "vars": {
            "bg": "#0e0e0f", "surface": "#1d1d20", "text": "#f4f4f4", "label": "#c6c6cb",
            "chip": "#aeaeb6", "dim": "#99999f", "subtext": "#99999f",
            "bar_bg": "#39393c", "bar_fill": "#f5f5f7", "high": "#ff686b",
            "prompt_user": "#aeaeb6", "prompt_symbol": "#c6c6cb",
        },
    },
    "relay": {
        "label": "转播蓝",
        "vars": {
            "bg": "#07132d", "surface": "#122753", "text": "#f3f7ff", "label": "#93caff",
            "chip": "#ffca43", "dim": "#91afd6", "subtext": "#91afd6",
            "bar_bg": "#29477b", "bar_fill": "#6bffce", "high": "#ff617d",
            "prompt_user": "#ffca43", "prompt_symbol": "#93caff",
        },
    },
    "orchid": {
        "label": "樱花奶油",
        "vars": {
            "bg": "#f8eff0", "surface": "#fffafb", "text": "#432735", "label": "#7e509a",
            "chip": "#a65a24", "dim": "#745367", "subtext": "#745367",
            "bar_bg": "#efdfea", "bar_fill": "#e07094", "high": "#b7304d",
            "prompt_user": "#a65a24", "prompt_symbol": "#7e509a",
        },
    },
    "carbon": {
        "label": "磷光绿",
        "vars": {
            "bg": "#07120d", "surface": "#0e2018", "text": "#e0ffed", "label": "#a7dc73",
            "chip": "#f2d16c", "dim": "#7fb898", "subtext": "#7fb898",
            "bar_bg": "#204334", "bar_fill": "#53eea0", "high": "#ff8657",
            "prompt_user": "#f2d16c", "prompt_symbol": "#a7dc73",
        },
    },
}

import json
import re
import uuid

from . import paths, storage

USER_THEMES_FILE = paths.data_root() / "overlays" / "user_themes.json"
_HEX_RE = re.compile(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_ALLOWED_KEYS = frozenset(THEMES["onedark"]["vars"].keys())


def _read_user():
    if not USER_THEMES_FILE.is_file():
        return {}
    try:
        raw = json.loads(USER_THEMES_FILE.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return {}
        return {
            k: v for k, v in raw.items()
            if isinstance(k, str) and k not in THEMES
            and isinstance(v, dict) and isinstance(v.get("label"), str)
            and isinstance(v.get("vars"), dict)
        }
    except Exception:      # noqa: BLE001
        return {}


def all_themes():
    """返回内置主题 + 用户自存主题的合并字典。"""
    out = dict(THEMES)
    for tid, entry in _read_user().items():
        out[tid] = {**entry, "source": "user"}
    return out


@storage.serialized
def save_custom(label: str, palette: dict):
    """将自定义色板保存为命名用户主题。返回 (id, entry, error)。"""
    name = str(label or "").strip()
    if not 1 <= len(name) <= 30:
        return None, None, "主题名称需要 1~30 个字"
    if not isinstance(palette, dict) or not palette:
        return None, None, "色板不能为空"
    clean_vars = {}
    for k, v in palette.items():
        if k not in _ALLOWED_KEYS:
            continue
        if not isinstance(v, str) or not _HEX_RE.fullmatch(v.strip()):
            return None, None, f"色值 {k} 格式不合法（需要 #RGB / #RRGGBB）"
        clean_vars[k] = v.strip()
    if not clean_vars:
        return None, None, "没有有效的颜色字段"

    base = dict(THEMES["onedark"]["vars"])
    base.update(clean_vars)
    user = _read_user()
    # 同名主题直接更新，否则生成唯一 ID
    existing_id = next((k for k, v in user.items() if v.get("label") == name), None)
    tid = existing_id or f"user-{uuid.uuid4().hex[:8]}"
    entry = {"label": name, "vars": base}
    user[tid] = entry
    storage.write_json(USER_THEMES_FILE, user)
    return tid, {**entry, "source": "user"}, None


@storage.serialized
def remove_custom(theme_id: str):
    """删除用户自定义主题；内置主题不可删除。"""
    if not isinstance(theme_id, str) or theme_id in THEMES:
        return False
    user = _read_user()
    if theme_id not in user:
        return False
    del user[theme_id]
    storage.write_json(USER_THEMES_FILE, user)
    return True

