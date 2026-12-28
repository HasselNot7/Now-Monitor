"""指标注册表：把「传感器 ID → 有名字、有单位、有阈值的指标」从代码里搬到数据里。

分发模型（0.3.0 起）：
- **用户文件 metrics.user.json 就是注册表的全部**。新装机器上它不存在 -> 注册表为空，
  AIDA64 导出的每个传感器都是"未知传感器"，用户在管理页自己挑着注册 —— 各家
  AIDA64 版本/主板不同，传感器名对不上是常态，内置的一套硬编码 ID 在别人机器上
  大半是死行，反而碍事。
- 内置的 metrics.json 降级为**默认指标集（预设）**：管理页一键"注册默认指标集"
  （seed_builtin）整包搬进用户文件，幂等；想要开箱即用的人一下就能上手。
- **迁移**：旧版装过、已有用户文件但没有 preset_seeded 标记的机器，首次加载时
  自动把内置集补进去并打标记 —— 行为与旧版"内置+用户合并"完全一致，老机器无感。

约定（重要）：
- `id` 用扁平名（cpu_usage），它是 /hw.json 里 matched 的键；`out` 才是输出路径（cpu.usage）。
- `out: null` 表示这条只作中间量，不出现在输出里（例如显存空闲，仅用于求总量）。
- 只有带 `sources.aida64` 的条目参与 matched / missing；聚合与派生条目不进这两张表。
- 单位一律在这里解读，数据源只出原始字符串。速率类标了 `rate_untrusted`，
  因为 AIDA64 导出的是自动换算后的显示值且不带单位，M4 要与 Windows 计数器对拍标定。
- 删除任何条目（save_custom 造的也好、预设搬进来的也好）= 从用户文件里删掉，
  对应传感器自动回到"未知传感器"池子。
"""

import json
import re
import uuid

from .. import formula, paths, storage
from ..calibrate import read_profile   # 单向依赖：calibrate 不认识 registry，无循环
from ..metrics import DISK_RX, TO_MBS, TO_MBPS, num, pick

REGISTRY_FILE = paths.resource("hwobs/registry/metrics.json")
USER_METRICS_FILE = paths.data_root() / "metrics.user.json"

_CACHED = None


def _skeleton():
    """注册表骨架：速率单位等元数据仍来自内置文件，条目本身全部来自用户。"""
    meta = json.loads(REGISTRY_FILE.read_text(encoding="utf-8"))
    return {"version": meta.get("version", 1),
            "rate_unit": meta.get("rate_unit", "KB/s"),
            "metrics": [], "_bytes_per_unit": read_profile()}


def _valid(entry):
    return isinstance(entry, dict) and entry.get("id") and entry.get("name")


def _build(user_path):
    try:
        data = _read_user(user_path)
    except ValueError:
        # 保留坏文件，管理页仍可启动。显式写操作继续报错，避免静默覆盖。
        return {**_skeleton(), "error": "metrics.user.json 格式损坏，请修复后重启"}
    # 旧版迁移：有用户文件但没有预设标记 -> 自动补内置集并打标记（见模块 docstring）。
    # 新装机没有这个文件，从空白开始，一切交给用户注册。
    if user_path.is_file() and not data.get("preset_seeded"):
        _append_builtin(data)
        data["preset_seeded"] = True
        _write_user(data, user_path)
    reg = _skeleton()
    reg["metrics"] = [e for e in data.get("metrics", []) if _valid(e)]
    return reg


@storage.serialized
def load(path=REGISTRY_FILE, user_path=None):
    """显式传 user_path（测试/工具）时绕过缓存现算；默认路径走单例缓存。"""
    user_path = USER_METRICS_FILE if user_path is None else paths.Path(user_path)
    global _CACHED
    if user_path == USER_METRICS_FILE:
        if _CACHED is None:
            _CACHED = _build(user_path)
        return _CACHED
    return _build(user_path)


@storage.serialized
def reload_():
    global _CACHED
    _CACHED = None
    return load()


def _read_user(user_path):
    user_path = paths.Path(user_path)
    if user_path.is_file():
        data = json.loads(user_path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("metrics"), list):
            raise ValueError("指标文件格式错误")
        return data
    return {"version": 1, "metrics": [], "preset_seeded": True}


def _write_user(data, user_path):
    storage.write_json(paths.Path(user_path), data)


def _append_builtin(data):
    """把内置指标集追加进 data（跳过已有 id，标上 preset）。原地改，返回新增 id 列表。"""
    meta = json.loads(REGISTRY_FILE.read_text(encoding="utf-8"))
    have = {m.get("id") for m in data.get("metrics", [])}
    added = []
    for m in meta.get("metrics", []):
        if not _valid(m) or m["id"] in have:
            continue
        e = dict(m)
        e.setdefault("preset", True)
        data.setdefault("metrics", []).append(e)
        have.add(e["id"])
        added.append(e["id"])
    return added


def with_builtin():
    """用副本预检模板依赖，保留用户已有的同名指标。"""
    data = {"metrics": list(load()["metrics"])}
    _append_builtin(data)
    return data


@storage.serialized
def seed_builtin(user_path=None):
    """一键注册内置指标集。幂等：已有的 id 原样保留。返回本次新增的 id 列表。"""
    user_path = USER_METRICS_FILE if user_path is None else paths.Path(user_path)
    data = _read_user(user_path)
    added = _append_builtin(data)
    data["preset_seeded"] = True
    _write_user(data, user_path)
    if user_path == USER_METRICS_FILE:
        reload_()
    return added


_OUT_KEY_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]{1,35}$")


def _normalize_out_key(raw):
    """校验用户指定的 custom.<key> 后缀；留空返回 (None, None)。"""
    if raw is None:
        return None, None
    s = str(raw).strip()
    if not s:
        return None, None
    if s.lower().startswith("custom."):
        s = s[7:].strip()
    if not _OUT_KEY_RE.fullmatch(s):
        return None, "路径名须以字母开头，2~36 位英文、数字或下划线（如 total_power）"
    return s.lower(), None


@storage.serialized
def save_custom(spec, sensors=None, user_path=None, reg=None, hwinfo_sensors=None):
    """把"未知传感器"或"公式运算"注册成用户指标（支持 aida64 / hwinfo / formula）。

    spec:
      - sensor 模式: {sensor_id, name, unit, digits, na_zero, out_key?, provider?("aida64"|"hwinfo")}
      - formula 模式: {provider: "formula", name, expr, unit, digits, out_key?, warn_op?, warn_value?}
    """
    reg = reg if reg is not None else load(user_path=user_path)
    provider = str(spec.get("provider") or "aida64").strip().lower()
    if provider not in ("aida64", "hwinfo", "formula"):
        return None, f"不支持的数据源：{provider!r}"
    name = str(spec.get("name") or "").strip()
    unit = str(spec.get("unit") or "").strip()
    try:
        digits = int(spec.get("digits", 0))
    except (TypeError, ValueError, OverflowError):
        digits = -1

    if not 1 <= len(name) <= 30:
        return None, "名称需要 1~30 个字"
    if not 0 <= digits <= 2:
        return None, "小数位只能是 0~2"
    if len(unit) > 12:
        return None, "单位太长（最多 12 个字）"

    custom_key, key_err = _normalize_out_key(spec.get("out_key"))
    if key_err:
        return None, key_err
    existing_outs = {m.get("out") for m in reg["metrics"] if m.get("out")}

    if provider == "formula":
        expr = str(spec.get("expr") or "").strip()
        known = set()
        for m in reg["metrics"]:
            if m.get("id"):
                known.add(m["id"])
            if m.get("out"):
                known.add(m["out"])
        refs, err = formula.validate_formula(expr, known)
        if err:
            return None, err
        if custom_key:
            out_path = f"custom.{custom_key}"
            if out_path in existing_outs:
                return None, f"路径 {out_path} 已被占用，请换一个名称"
            mid = f"custom_{custom_key}"
            if any(m.get("id") == mid for m in reg["metrics"]):
                mid = f"custom_calc_{custom_key}_{uuid.uuid4().hex[:4]}"
        else:
            slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:24] or uuid.uuid4().hex[:8]
            mid = f"custom_calc_{slug}"
            if any(m.get("id") == mid for m in reg["metrics"]):
                mid = f"custom_calc_{slug}_{uuid.uuid4().hex[:4]}"
            out_path = "custom." + mid[len("custom_"):]
        entry = {
            "id": mid,
            "out": out_path,
            "name": name,
            "kind": "gauge",
            "unit": unit or None,
            "digits": digits,
            "custom": True,
            "formula": expr,
            "refs": refs,
        }
        warn_op = spec.get("warn_op")
        warn_val = spec.get("warn_value")
        if warn_op in (">=", "<=") and isinstance(warn_val, (int, float)) and not isinstance(warn_val, bool):
            entry["warn"] = {"op": warn_op, "value": float(warn_val)}
    else:
        sid = str(spec.get("sensor_id") or "").strip()
        if provider == "aida64":
            if not re.fullmatch(r"[A-Za-z0-9]{3,24}", sid):
                return None, f"传感器 ID 不合法：{sid!r}"
            if sensors is not None and sid not in sensors:
                return None, f"AIDA64 当前没有导出 {sid}，无法注册"
            slug = re.sub(r"[^a-z0-9]", "", sid.lower())
            mid = "custom_" + slug
            out_path = f"custom.{custom_key}" if custom_key else ("custom." + sid.lower())
            sources_def = {"aida64": [sid]}
        else:
            if not 1 <= len(sid) <= 120:
                return None, "HWiNFO64 传感器名称不合法"
            if hwinfo_sensors is not None and sid not in {s["id"] for s in hwinfo_sensors}:
                return None, f"HWiNFO64 当前没有找到传感器 {sid}"
            slug = re.sub(r"[^a-z0-9]+", "_", sid.lower()).strip("_")[:36] or f"hw{abs(hash(sid)) % 100000}"
            mid = "custom_hw_" + slug
            out_path = f"custom.{custom_key}" if custom_key else ("custom.hw_" + slug)
            sources_def = {"hwinfo": [sid]}

        if any(m.get("id") == mid for m in reg["metrics"]):
            return None, f"{sid} 已经注册过了（自定义指标列表里找找）"
        if out_path in existing_outs:
            return None, f"路径 {out_path} 已被占用，请换一个名称"

        entry = {"id": mid, "out": out_path, "name": name, "kind": "gauge",
                 "unit": unit or None, "digits": digits, "custom": True,
                 "sources": sources_def}
        if spec.get("na_zero"):
            entry["na_zero"] = True

    user_path = USER_METRICS_FILE if user_path is None else paths.Path(user_path)
    data = _read_user(user_path)
    data["metrics"] = [m for m in data.get("metrics", []) if m.get("id") != mid]
    data["metrics"].append(entry)
    _write_user(data, user_path)
    if user_path == USER_METRICS_FILE:
        reload_()
    return entry, None


@storage.serialized
def update_custom(spec, user_path=None):
    """原地编辑已存在的自定义指标（支持修改名称、路径、公式、单位、小数位与告警阈值）。"""
    mid = str((spec or {}).get("id") or "").strip()
    if not mid:
        return None, "缺少指标 id"
    user_path = USER_METRICS_FILE if user_path is None else paths.Path(user_path)
    data = _read_user(user_path)
    idx = next((i for i, m in enumerate(data.get("metrics", [])) if m.get("id") == mid), None)
    if idx is None:
        return None, "找不到这个自定义指标"
    cur = dict(data["metrics"][idx])
    if not cur.get("custom"):
        return None, "仅支持编辑自定义指标"

    name = str(spec.get("name", cur.get("name", "")) or "").strip()
    unit = str(spec.get("unit", cur.get("unit") or "") or "").strip()
    try:
        digits = int(spec.get("digits", cur.get("digits", 0)))
    except (TypeError, ValueError, OverflowError):
        digits = -1
    if not 1 <= len(name) <= 30:
        return None, "名称需要 1~30 个字"
    if not 0 <= digits <= 2:
        return None, "小数位只能是 0~2"
    if len(unit) > 12:
        return None, "单位太长（最多 12 个字）"

    old_out = cur.get("out")
    if "out_key" in spec and str(spec.get("out_key") or "").strip():
        custom_key, key_err = _normalize_out_key(spec.get("out_key"))
        if key_err:
            return None, key_err
        new_out = f"custom.{custom_key}"
        if new_out != old_out:
            other_outs = {m.get("out") for i, m in enumerate(data.get("metrics", [])) if i != idx}
            if new_out in other_outs:
                return None, f"路径 {new_out} 已被占用，请换一个名称"
            cur["out"] = new_out
            # 同步更新引用了旧路径的公式指标
            if old_out:
                for i, other in enumerate(data.get("metrics", [])):
                    if i == idx or not other.get("formula"):
                        continue
                    if f"{{{old_out}}}" in other["formula"]:
                        other["formula"] = other["formula"].replace(f"{{{old_out}}}", f"{{{new_out}}}")
                        other["refs"] = formula.extract_refs(other["formula"])

    cur["name"] = name
    cur["unit"] = unit or None
    cur["digits"] = digits

    if cur.get("formula") or "expr" in spec:
        expr = str(spec.get("expr", cur.get("formula", "")) or "").strip()
        known = {k for m in data.get("metrics", []) if m.get("id") != mid
                 for k in (m.get("id"), m.get("out")) if k}
        refs, err = formula.validate_formula(expr, known)
        if err:
            return None, err
        cur["formula"] = expr
        cur["refs"] = refs
    elif "na_zero" in spec:
        if spec.get("na_zero"):
            cur["na_zero"] = True
        else:
            cur.pop("na_zero", None)

    warn_op = spec.get("warn_op")
    warn_val = spec.get("warn_value")
    if warn_op in (">=", "<=") and isinstance(warn_val, (int, float)) and not isinstance(warn_val, bool):
        cur["warn"] = {"op": warn_op, "value": float(warn_val)}
    elif "warn_op" in spec:
        cur.pop("warn", None)

    data["metrics"][idx] = cur
    _write_user(data, user_path)
    if user_path == USER_METRICS_FILE:
        reload_()
    return cur, None


@storage.serialized
def remove_custom(metric_id, user_path=None):
    """删除一个指标（自定义的、预设搬来的都一样）。删掉后它的传感器回到未知池。"""
    user_path = USER_METRICS_FILE if user_path is None else paths.Path(user_path)
    data = _read_user(user_path)
    kept = [m for m in data.get("metrics", []) if m.get("id") != metric_id]
    if len(kept) == len(data.get("metrics", [])):
        return False
    data["metrics"] = kept
    _write_user(data, user_path)
    if user_path == USER_METRICS_FILE:
        reload_()
    return True


def unclaimed_ids(sensors, reg=None):
    """导出了、但注册表和磁盘内部逻辑都不认领的传感器 ID。

    这些就是管理页"未知传感器"区块的候选：认领 = 注册表 sources 列出、
    agg 正则命中，或 DISK_RX（磁盘速率，代码内部消费）。
    """
    reg = reg or load()
    claimed = set()
    for m in reg["metrics"]:
        claimed |= set(m.get("sources", {}).get("aida64", []))
        if m.get("regex"):
            rx = re.compile(m["regex"])
            claimed |= {s for s in sensors if rx.match(s)}
    claimed |= {s for s in sensors if DISK_RX.match(s)}
    return sorted(set(sensors) - claimed)


def unclaimed_hwinfo(raw_sensors, reg=None):
    """尚未注册为自定义指标的 HWiNFO64 原始传感器。"""
    if not raw_sensors:
        return []
    reg = reg or load()
    claimed = set()
    for m in reg["metrics"]:
        claimed |= set(m.get("sources", {}).get("hwinfo", []))
    return [s for s in raw_sensors if s["id"] not in claimed]


def _convert(m, raw_total, rate_unit, bytes_per_unit=None):
    kind = m.get("convert")
    if kind == "rate_to_mbps":
        return raw_total * 8 / bytes_per_unit if bytes_per_unit else raw_total * TO_MBPS[rate_unit]
    if kind == "rate_to_mb_per_s":
        return (raw_total * bytes_per_unit / 1024 ** 2 if bytes_per_unit
                else raw_total * TO_MBS[rate_unit])
    return raw_total


def _aggregate(sensors, m, rate_unit, bytes_per_unit=None):
    rx = re.compile(m["regex"])
    vals = [num(raw) for sid, (_label, raw) in sensors.items() if rx.match(sid)]
    vals = [v for v in vals if v is not None]
    if not vals:
        return None
    if m["agg"] == "regex_max":
        return max(vals)
    if m["agg"] == "regex_min":
        return min(vals)
    return round(_convert(m, sum(vals), rate_unit, bytes_per_unit), 2)


def resolve(sensors, reg=None, fallbacks=None, winapi_values=None, extra_fallbacks=None,
            source_order=None, hwinfo_raw=None):
    """返回 (指标值, 命中的传感器ID, 缺失的候选ID列表, 每个指标的数据来源)。

    fallbacks: {兜底键: 数值}，例如 {"net_up": 6.32, "net_down": 0.4}。
    winapi_values: {指标id: 数值}，Windows 自己就能算出来的指标（内存等）。
    extra_fallbacks: {指标id: (数值, 来源标签)}，多数据源映射（HWiNFO64 / NVML / Windows CPU）。
    source_order: 数据源优先级列表，默认 ["aida64", "hwinfo", "nvml", "winapi"]；
      若用户把 HWiNFO64 或 NVML 排在 AIDA64 前面，对应来源将优先于 AIDA64 生效。
    hwinfo_raw: HWiNFO64 原始传感器字典 {orig_label: (val, user_label)}，用于自定义 HWiNFO 指标。
    """
    reg = reg or load()
    fallbacks = fallbacks or {}
    winapi_values = winapi_values or {}
    extra_fallbacks = extra_fallbacks or {}
    hwinfo_raw = hwinfo_raw or {}
    order = list(source_order) if source_order else ["aida64", "hwinfo", "nvml", "winapi"]
    rank = {name: idx for idx, name in enumerate(order)}
    rate_unit = reg["rate_unit"]
    values, matched, missing, sources = {}, {}, [], {}

    def _provider_of(src_label):
        if not src_label:
            return ""
        return src_label.split(":", 1)[0]

    for m in reg["metrics"]:
        mid = m["id"]
        ids = m.get("sources", {}).get("aida64")
        hw_ids = m.get("sources", {}).get("hwinfo")

        if ids:
            sid, val = pick(sensors, ids, m.get("na_zero", False))
            if not m.get("custom"):
                matched[mid] = sid
            sources[mid] = f"aida64:{sid}" if sid else None
            if sid is None:
                missing.append(ids[0])
            values[mid] = val
        elif hw_ids:
            hit_val, hit_src = None, None
            for hid in hw_ids:
                if hid in hwinfo_raw:
                    rv, rlabel = hwinfo_raw[hid]
                    if rv is not None and not (m.get("na_zero", False) and rv == 0):
                        hit_val, hit_src = rv, f"hwinfo:{rlabel}"
                        break
            values[mid] = hit_val
            sources[mid] = hit_src
        elif m.get("agg"):
            val = _aggregate(sensors, m, rate_unit, reg.get("_bytes_per_unit"))
            values[mid] = val
            sources[mid] = f"aida64:{m['agg']}" if val is not None else None
        elif (wkey := m.get("sources", {}).get("winapi")):
            val = winapi_values.get(mid)
            values[mid] = val
            sources[mid] = f"winapi:{wkey}" if val is not None else None

        fb = m.get("winapi_fallback")
        if fb and values.get(mid) is None and fallbacks.get(fb) is not None:
            values[mid] = fallbacks[fb]
            matched[mid] = "winapi"
            sources[mid] = f"winapi:{fb}"

        if mid in extra_fallbacks:
            ev, esrc = extra_fallbacks[mid]
            if ev is not None:
                cur_val = values.get(mid)
                cur_prov = _provider_of(sources.get(mid))
                new_prov = _provider_of(esrc)
                if cur_val is None or rank.get(new_prov, 99) < rank.get(cur_prov, 99):
                    values[mid] = ev
                    sources[mid] = esrc

    # 派生量单独一轮，这样 JSON 里的条目顺序不会静默影响结果
    for m in reg["metrics"]:
        if m.get("sum_of"):
            parts = [values.get(i) for i in m["sum_of"]]
            values[m["id"]] = None if any(p is None for p in parts) else sum(parts)
            srcs = {sources.get(i) for i in m["sum_of"]}
            sources[m["id"]] = "+".join(sorted(x for x in srcs if x)) or None

    # 公式运算自定义指标（支持链式引用，最多 3 轮；使用显示口径值即 raw / divide）
    formula_metrics = [m for m in reg["metrics"] if m.get("formula")]
    if formula_metrics:
        for _ in range(3):
            env = {}
            for m in reg["metrics"]:
                v = values.get(m["id"])
                if v is None:
                    continue
                div = m.get("divide") or 1
                shown = v / div
                env[m["id"]] = shown
                if m.get("out"):
                    env[m["out"]] = shown
            changed = False
            for m in formula_metrics:
                if values.get(m["id"]) is not None:
                    continue
                res = formula.evaluate(m["formula"], env)
                if res is not None:
                    digits = m.get("digits", 0)
                    values[m["id"]] = round(res, digits) if isinstance(digits, int) and digits >= 0 else res
                    sources[m["id"]] = f"formula:{m['formula']}"
                    changed = True
            if not changed:
                break

    return values, matched, missing, sources


def apply(values, reg=None):
    """按 out 路径装配成嵌套字典。"""
    reg = reg or load()
    tree = {}
    for m in reg["metrics"]:
        path = m.get("out")
        if not path:
            continue
        node = tree
        keys = path.split(".")
        for k in keys[:-1]:
            node = node.setdefault(k, {})
        node[keys[-1]] = values.get(m["id"])
    return tree


def by_id(metric_id, reg=None):
    for m in (reg or load())["metrics"]:
        if m["id"] == metric_id:
            return m
    return None
