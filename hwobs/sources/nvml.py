"""NVIDIA NVML 直读源（纯 ctypes 加载本机 nvml.dll，零第三方依赖）。

不开 AIDA64 / HWiNFO 时，只要系统装了 NVIDIA 驱动，即可直接拿到显卡使用率、
核心温度、功耗、TDP 占比、显存已用/空闲/占用率、核心频率与显存频率。
非 N 卡或驱动不可用时静默降级返回空字典，不抛异常、不重复加载。
"""

import ctypes
import os
import sys
from pathlib import Path

_INIT_DONE = False
_LIB = None
_DEV = None


class _Utilization(ctypes.Structure):
    _fields_ = [("gpu", ctypes.c_uint), ("memory", ctypes.c_uint)]


class _Memory(ctypes.Structure):
    _fields_ = [("total", ctypes.c_ulonglong), ("free", ctypes.c_ulonglong), ("used", ctypes.c_ulonglong)]


def _load_dll():
    if sys.platform != "win32":
        return None
    candidates = [
        "nvml.dll",
        str(Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "nvml.dll"),
        str(Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "NVIDIA Corporation" / "NVSMI" / "nvml.dll"),
    ]
    for path in candidates:
        try:
            return ctypes.CDLL(path)
        except OSError:
            continue
    return None


def _ensure_init():
    global _INIT_DONE, _LIB, _DEV
    if _INIT_DONE:
        return _LIB is not None and _DEV is not None
    _INIT_DONE = True
    lib = _load_dll()
    if lib is None:
        return False
    try:
        if lib.nvmlInit_v2() != 0:
            return False
        dev = ctypes.c_void_p()
        if lib.nvmlDeviceGetHandleByIndex_v2(0, ctypes.byref(dev)) != 0:
            return False
        _LIB = lib
        _DEV = dev
        return True
    except Exception:      # noqa: BLE001
        _LIB = None
        _DEV = None
        return False


def available():
    return _ensure_init()


def read_gpu():
    """返回 {metric_id: (value, source_label)}；无 N 卡或读取失败返回空字典。"""
    if not _ensure_init():
        return {}
    lib, dev = _LIB, _DEV
    out = {}

    try:
        util = _Utilization()
        if lib.nvmlDeviceGetUtilizationRates(dev, ctypes.byref(util)) == 0:
            out["gpu_usage"] = (float(util.gpu), "nvml:gpu0")
    except Exception:      # noqa: BLE001
        pass

    try:
        temp = ctypes.c_uint()
        # NVML_TEMPERATURE_GPU = 0
        if lib.nvmlDeviceGetTemperature(dev, 0, ctypes.byref(temp)) == 0 and temp.value > 0:
            out["gpu_temp"] = (float(temp.value), "nvml:gpu0")
    except Exception:      # noqa: BLE001
        pass

    try:
        mem = _Memory()
        if lib.nvmlDeviceGetMemoryInfo(dev, ctypes.byref(mem)) == 0 and mem.total > 0:
            mb = 1024 * 1024
            used_mb = round(mem.used / mb, 1)
            free_mb = round(mem.free / mb, 1)
            out["gpu_mem_used"] = (used_mb, "nvml:gpu0")
            out["gpu_mem_free"] = (free_mb, "nvml:gpu0")
            out["gpu_mem_pct"] = (round(mem.used / mem.total * 100.0, 1), "nvml:gpu0")
    except Exception:      # noqa: BLE001
        pass

    try:
        clk = ctypes.c_uint()
        # NVML_CLOCK_GRAPHICS = 0, NVML_CLOCK_MEM = 2
        if lib.nvmlDeviceGetClockInfo(dev, 0, ctypes.byref(clk)) == 0:
            out["gpu_clock"] = (float(clk.value), "nvml:gpu0")
        mclk = ctypes.c_uint()
        if lib.nvmlDeviceGetClockInfo(dev, 2, ctypes.byref(mclk)) == 0:
            out["gpu_mem_clock"] = (float(mclk.value), "nvml:gpu0")
    except Exception:      # noqa: BLE001
        pass

    try:
        mw = ctypes.c_uint()
        if lib.nvmlDeviceGetPowerUsage(dev, ctypes.byref(mw)) == 0:
            watts = round(mw.value / 1000.0, 1)
            out["gpu_power"] = (watts, "nvml:gpu0")
            limit = ctypes.c_uint()
            if lib.nvmlDeviceGetPowerManagementLimit(dev, ctypes.byref(limit)) == 0 and limit.value > 0:
                out["gpu_tdp"] = (round(mw.value / limit.value * 100.0, 1), "nvml:gpu0")
    except Exception:      # noqa: BLE001
        pass

    return out
