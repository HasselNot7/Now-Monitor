"""把各数据源的读数装配成叠加层用的那一份 JSON。

指标清单、单位、阈值、聚合方式全在 registry/metrics.json；本文件只负责：
读源 → 交给 registry 解析装配 → 补上注册表表达不了的少数项（Windows 内存、
网卡编号列表、磁盘列表、共享内存预算）。
"""

import time

from . import metrics, registry, sources_cfg
from .sources import aida64, hwinfo, nvml, winapi


def _net_fallback(sensors):
    """AIDA64 没给网卡速率时才启动 Windows 采样（单次约 1.3 秒，不能放在请求路径上）。"""
    directions = {m.group(2) for sid, (_, raw) in sensors.items()
                  if (m := metrics.NIC_RX.match(sid)) and metrics.num(raw) is not None}
    if directions == {"UL", "DL"}:
        return {}
    winapi.start_net_sampler()
    up, down = winapi.net_mbps()
    return {"net_up": up, "net_down": down}


def _collect_extra_fallbacks(cores, order, disabled):
    """按用户配置的优先级收集多数据源读数（HWiNFO64 / NVML / Windows CPU 均值）。"""
    extra = {}
    hw_raw_map = {}
    hw_online = False
    nvml_online = False

    hw_data = {}
    if "hwinfo" not in disabled:
        raw_list = hwinfo.read_raw_sensors()
        if raw_list:
            hw_online = True
            hw_raw_map = {item["id"]: (item["value"], item["label"]) for item in raw_list}
        hw_data = hwinfo.read_metrics()
        if hw_data:
            hw_online = True

    nvml_data = {}
    if "nvml" not in disabled:
        nvml_data = nvml.read_gpu()
        nvml_online = bool(nvml_data)

    win_cpu = {}
    if "winapi" not in disabled:
        valid_cores = [c for c in (cores or []) if isinstance(c, (int, float))]
        if valid_cores:
            win_cpu["cpu_usage"] = (round(sum(valid_cores) / len(valid_cores), 1), "winapi:cpu")

    buckets = {"hwinfo": hw_data, "nvml": nvml_data, "winapi": win_cpu}
    for src in order:
        if src in disabled or src not in buckets:
            continue
        for k, v in buckets[src].items():
            extra.setdefault(k, v)

    return extra, hw_raw_map, hw_online, nvml_online


def snapshot():
    reg = registry.load()
    scfg = sources_cfg.load()
    order = scfg["order"]
    disabled = set(scfg["disabled"])
    out = {"ts": round(time.time(), 1), "rate_unit": reg["rate_unit"]}

    if "aida64" in disabled:
        sensors, shm_bytes = None, 0
    else:
        sensors, shm_bytes = aida64.read_sensors()
    aida_online = sensors is not None

    cores = [] if "winapi" in disabled else winapi.core_usage()
    extra_fb, hw_raw_map, hw_online, nvml_online = _collect_extra_fallbacks(cores, order, disabled)

    active_sources = []
    for src in order:
        if src in disabled:
            continue
        if src == "aida64" and aida_online:
            active_sources.append("AIDA64")
        elif src == "hwinfo" and hw_online:
            active_sources.append("HWiNFO64")
        elif src == "nvml" and nvml_online:
            active_sources.append("NVML")
        elif src == "winapi":
            active_sources.append("Windows")

    degraded = None
    if not aida_online:
        sensors, shm_bytes = {}, 0
        fallback_names = [n for n in active_sources if n != "Windows"]
        if "aida64" in disabled:
            degraded = None if fallback_names else "AIDA64 已手动禁用，仅显示 Windows 自带指标"
        elif fallback_names:
            degraded = f"AIDA64 未运行，已自动回退至 {' / '.join(fallback_names)} + Windows 指标"
        else:
            degraded = "AIDA64 未运行，仅显示 Windows 自带指标"

    if "winapi" in disabled:
        used, total, pct = None, None, None
        net_fb = {}
    else:
        used, total, pct = winapi.windows_ram()
        net_fb = _net_fallback(sensors) if any(m.get("winapi_fallback") for m in reg["metrics"]) else {}

    values, matched, missing, sources = registry.resolve(
        sensors, reg, net_fb,
        winapi_values={"ram_used": used, "ram_total": total},
        extra_fallbacks=extra_fb,
        source_order=order,
        hwinfo_raw=hw_raw_map)
    tree = registry.apply(values, reg)

    # 内存占用率优先用更高优先级数据源的值，拿不到再退回 Windows 自己算的。
    if "ram" in tree and "pct" in tree["ram"]:
        if values.get("ram_pct") is None:
            tree["ram"]["pct"] = pct
            sources["ram_pct"] = "winapi:memory" if pct is not None else None
    tree.setdefault("net", {})["active_nics"] = metrics.active_nics(sensors)

    # 统计每个数据源当前实际贡献了多少项有读数的指标
    contrib = {k: 0 for k in sources_cfg.DEFAULT_ORDER}
    for src_val in sources.values():
        if not src_val:
            continue
        for part in src_val.split("+"):
            prov = part.split(":", 1)[0]
            if prov in contrib:
                contrib[prov] += 1

    source_status = {
        "aida64": {"online": aida_online, "enabled": "aida64" not in disabled, "count": contrib["aida64"]},
        "hwinfo": {"online": hw_online, "enabled": "hwinfo" not in disabled, "count": contrib["hwinfo"]},
        "nvml": {"online": nvml_online, "enabled": "nvml" not in disabled, "count": contrib["nvml"]},
        "winapi": {"online": "winapi" not in disabled, "enabled": "winapi" not in disabled, "count": contrib["winapi"]},
    }

    out.update(
        ok=True,
        degraded=degraded,
        active_sources=active_sources,
        source_order=order,
        source_status=source_status,
        exported=len(sensors),
        shm={"bytes": shm_bytes, "limit": aida64.SHM_SIZE,
             "pct": round(shm_bytes / aida64.SHM_SIZE * 100)},
        **tree,
        logical_cpu=cores,
        disk=metrics.disks(sensors, reg["rate_unit"]),
        matched=matched,
        sources=sources,
        missing=missing,
    )
    return out


def debug_dump():
    sensors, shm_bytes = aida64.read_sensors()
    if sensors is None:
        return {"error": f"共享内存 {aida64.SHM_NAME} 打不开"}
    return {"exported": len(sensors), "shm_bytes": shm_bytes, "shm_limit": aida64.SHM_SIZE,
            "missing": snapshot().get("missing"),
            "sensors": [{"id": k, "label": v[0], "value": v[1]} for k, v in sensors.items()]}
