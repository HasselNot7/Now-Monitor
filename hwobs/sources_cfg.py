"""多数据源优先级与开关持久化（AIDA64 / HWiNFO64 / NVML / Windows）。

默认顺序：["aida64", "hwinfo", "nvml", "winapi"]，全部启用。
用户可在「指标总表」调整优先级或单独禁用某个数据源；未配置时零副作用沿用默认顺序。
"""

import json

from . import paths, storage

SOURCES_FILE = paths.data_root() / "overlays" / "sources.json"
DEFAULT_ORDER = ["aida64", "hwinfo", "nvml", "winapi"]
VALID_SOURCES = frozenset(DEFAULT_ORDER)

SOURCE_META = {
    "aida64": {"label": "AIDA64", "desc": "RTSS 共享内存"},
    "hwinfo": {"label": "HWiNFO64", "desc": "HWiNFO 共享内存"},
    "nvml": {"label": "NVML", "desc": "NVIDIA 驱动直读"},
    "winapi": {"label": "Windows", "desc": "系统内置计数器"},
}


def load():
    """返回 {"order": [...], "disabled": [...]}。"""
    order = list(DEFAULT_ORDER)
    disabled = []
    if SOURCES_FILE.is_file():
        try:
            raw = json.loads(SOURCES_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                raw_order = raw.get("order")
                if isinstance(raw_order, list):
                    seen = [s for s in raw_order if isinstance(s, str) and s in VALID_SOURCES]
                    for s in DEFAULT_ORDER:
                        if s not in seen:
                            seen.append(s)
                    order = seen
                raw_dis = raw.get("disabled")
                if isinstance(raw_dis, list):
                    disabled = [s for s in raw_dis if isinstance(s, str) and s in VALID_SOURCES]
        except Exception:      # noqa: BLE001
            pass
    return {"order": order, "disabled": disabled}


@storage.serialized
def save(spec: dict):
    """校验并保存数据源顺序与禁用列表。返回 (配置, 错误)。"""
    if not isinstance(spec, dict):
        return None, "请求必须是对象"
    raw_order = spec.get("order", DEFAULT_ORDER)
    if not isinstance(raw_order, list):
        return None, "order 必须是数组"
    order = []
    for s in raw_order:
        if isinstance(s, str) and s in VALID_SOURCES and s not in order:
            order.append(s)
    for s in DEFAULT_ORDER:
        if s not in order:
            order.append(s)

    raw_dis = spec.get("disabled", [])
    if not isinstance(raw_dis, list):
        return None, "disabled 必须是数组"
    disabled = [s for s in dict.fromkeys(raw_dis) if isinstance(s, str) and s in VALID_SOURCES]
    if len(disabled) >= len(DEFAULT_ORDER):
        return None, "至少保留一个启用的数据源"

    data = {"order": order, "disabled": disabled}
    storage.write_json(SOURCES_FILE, data)
    return data, None
