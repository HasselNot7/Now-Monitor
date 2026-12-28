"""HWiNFO64 共享内存只读源（Global\\HWiNFO_SENS_SM2，纯 ctypes 零依赖）。

当用户运行 HWiNFO64 并开启「Shared Memory Support」时，无需 AIDA64 即可直接读取
CPU/GPU 温度、功耗、频率、电压、风扇与内存温度等核心传感器。未运行时静默返回空字典。
"""

import ctypes
import math
import struct
import sys
from ctypes import wintypes

SHM_NAMES = ("Global\\HWiNFO_SENS_SM2", "Local\\HWiNFO_SENS_SM2")
HEADER_SIG = 0x53695748  # 'HWiS'
HEADER_FMT = "<IIIqIIIIII"  # 44 bytes
HEADER_SIZE = struct.calcsize(HEADER_FMT)
# Reading entry prefix: tReading(I), dwSensorIndex(I), dwReadingID(I),
# szLabelOrig(128s), szLabelUser(128s), szUnit(16s), Value(d)
READING_FMT = "<III128s128s16sd"
READING_MIN_SIZE = struct.calcsize(READING_FMT)

# tReading enum values in HWiNFO64 SDK
TYPE_TEMP = 1
TYPE_VOLT = 2
TYPE_FAN = 3
TYPE_POWER = 5
TYPE_CLOCK = 6
TYPE_USAGE = 7

if sys.platform == "win32":
    _k32 = ctypes.windll.kernel32
    _k32.OpenFileMappingW.restype = ctypes.c_void_p
    _k32.OpenFileMappingW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
    _k32.MapViewOfFile.restype = ctypes.c_void_p
    _k32.MapViewOfFile.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, ctypes.c_size_t]
    _k32.CloseHandle.argtypes = [wintypes.HANDLE]
    _k32.UnmapViewOfFile.argtypes = [ctypes.c_void_p]
else:
    _k32 = None


def _cstr(raw: bytes) -> str:
    return raw.split(b"\x00", 1)[0].decode("mbcs", "replace").strip()


def _match_metric(rtype: int, label_l: str, unit_l: str, val: float):
    """把 HWiNFO 传感器读数映射到 Now-Monitor 内置 metric id（优先匹配通用英文原名）。"""
    if rtype == TYPE_USAGE:
        if "total cpu usage" in label_l:
            return "cpu_usage", round(val, 1)
        if "gpu core load" in label_l or "gpu d3d usage" in label_l:
            return "gpu_usage", round(val, 1)
        if "gpu memory controller load" in label_l or "gpu memory usage" in label_l:
            if "%" in unit_l:
                return "gpu_mem_pct", round(val, 1)
        if "physical memory load" in label_l:
            return "ram_pct", round(val, 1)
        if "gpu power" in label_l and "%" in unit_l:
            return "gpu_tdp", round(val, 1)

    elif rtype == TYPE_TEMP and val > 0:
        if "cpu package" in label_l or "cpu (tctl/tdie)" in label_l or label_l == "cpu":
            return "cpu_temp", round(val, 1)
        if "gpu temperature" in label_l or label_l == "gpu":
            return "gpu_temp", round(val, 1)
        if "gpu hot spot" in label_l or "gpu hotspot" in label_l:
            return "gpu_hotspot", round(val, 1)
        if "gpu memory junction" in label_l or "gpu memory temp" in label_l:
            return "gpu_memtemp", round(val, 1)
        if "motherboard" in label_l or "system" == label_l:
            return "mobo_temp", round(val, 1)
        if "dimm" in label_l and "temp" in label_l:
            return "dimm_max", round(val, 1)

    elif rtype == TYPE_POWER:
        if "cpu package power" in label_l:
            return "cpu_power", round(val, 1)
        if "gpu power" in label_l and "w" in unit_l:
            return "gpu_power", round(val, 1)

    elif rtype == TYPE_CLOCK:
        if "core clocks (avg)" in label_l or "effective clock" in label_l:
            return "cpu_clock", round(val, 1)
        if "gpu clock" in label_l:
            return "gpu_clock", round(val, 1)
        if "gpu memory clock" in label_l:
            return "gpu_mem_clock", round(val, 1)

    elif rtype == TYPE_VOLT:
        if "vcore" in label_l or "cpu core voltage" in label_l:
            return "cpu_volt", round(val, 3)
        if "gpu core voltage" in label_l:
            return "gpu_volt", round(val, 3)

    elif rtype == TYPE_FAN:
        if "cpu" in label_l and "fan" in label_l:
            return "cpu_fan", round(val, 0)

    elif rtype == 8:  # TYPE_OTHER
        if "gpu memory allocated" in label_l or "gpu dedicated" in label_l:
            if "mb" in unit_l:
                return "gpu_mem_used", round(val, 1)
            if "gb" in unit_l:
                return "gpu_mem_used", round(val * 1024.0, 1)

    return None, None


def _open_mapping():
    if _k32 is None:
        return None
    for name in SHM_NAMES:
        handle = _k32.OpenFileMappingW(0x0004, False, name)
        if handle:
            return handle
    return None


def read_raw_sensors():
    """读取 HWiNFO64 共享内存全部原始传感器列表，供「自定义指标」扫描与自定义 HWiNFO 指标解析使用。
    返回 [{"id": orig_label, "label": user_label, "value": float, "unit": str, "type": int}, ...]。
    未开启共享内存时返回 None。"""
    handle = _open_mapping()
    if not handle:
        return None
    ptr = None
    try:
        ptr = _k32.MapViewOfFile(handle, 0x0004, 0, 0, 0)
        if not ptr:
            return None
        head = ctypes.string_at(ptr, HEADER_SIZE)
        sig, _ver, _rev, _poll, _s_off, _s_sz, _s_num, r_off, r_sz, r_num = struct.unpack(HEADER_FMT, head)
        if sig != HEADER_SIG or r_sz < READING_MIN_SIZE or r_num == 0 or r_num > 4096:
            return None
        total_bytes = r_off + r_sz * r_num
        if total_bytes > 16 * 1024 * 1024:
            return None
        buf = ctypes.string_at(ptr + r_off, r_sz * r_num)
    except Exception:      # noqa: BLE001
        return None
    finally:
        if ptr:
            _k32.UnmapViewOfFile(ptr)
        _k32.CloseHandle(handle)

    items = []
    seen = set()
    for i in range(r_num):
        chunk = buf[i * r_sz : i * r_sz + READING_MIN_SIZE]
        rtype, _sidx, _rid, orig_b, user_b, unit_b, val = struct.unpack(READING_FMT, chunk)
        if not math.isfinite(val):
            continue
        orig = _cstr(orig_b)
        if not orig:
            continue
        user = _cstr(user_b) or orig
        unit = _cstr(unit_b)
        key = orig
        if key in seen:
            continue
        seen.add(key)
        items.append({
            "id": orig,
            "label": user,
            "value": round(val, 3),
            "unit": unit,
            "type": rtype,
        })
    return items


def read_metrics():
    """读取 HWiNFO64 共享内存，返回 {metric_id: (value, source_label)}。未开启时返回空字典。"""
    raw = read_raw_sensors()
    if not raw:
        return {}
    out = {}
    for item in raw:
        mid, converted = _match_metric(item["type"], item["id"].lower(), item["unit"].lower(), item["value"])
        if mid and converted is not None:
            if mid == "dimm_max" and mid in out:
                if converted > out[mid][0]:
                    out[mid] = (converted, f"hwinfo:{item['label']}")
            elif mid not in out:
                out[mid] = (converted, f"hwinfo:{item['label']}")
    return out
