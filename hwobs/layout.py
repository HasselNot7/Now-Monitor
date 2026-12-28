"""版式校验：把"静默裁切"变成明确报错。

起因是实测复现的一个坑：把 cards 行的 cols 从 4 改成 3、卡片仍是 4 个时，第 4 张卡换行，
chips 被顶到 bottom=204 而 body 只有 170，底部整块消失且没有任何提示。
管理界面允许用户改版式，就必须先有这道校验，否则每个用户都会踩一遍。

v2 之后校验器的几何全部来自配置本身（部件注册表 widgets.py 的默认值 + 用户的
覆盖值），渲染器按同一份配置内联应用样式 —— 改字号、改内边距不再需要"同步改这里"。
"""

from . import refs, widgets
from .widgets import is_color


def _known_paths(reg):
    return {m["out"] for m in reg["metrics"] if m.get("out")} | {m["id"] for m in reg["metrics"]}


def _valid_font(value):
    return (isinstance(value, str) and 0 < len(value) <= 80 and
            all(ch.isalnum() or ch in " _-." for ch in value))


def _typography_check(w, errors):
    formats = w.get("typography", {})
    if not isinstance(formats, dict) or len(formats) > 512:
        errors.append("文字样式需要对象，最多 512 个位置")
    else:
        for key, fmt in formats.items():
            if (not isinstance(key, str) or not key.isascii() or not key.isalnum() or len(key) > 24
                    or not isinstance(fmt, dict)
                    or set(fmt) - {"font", "fontZh", "size", "weight", "spacing", "color", "italic"}
                    or ("font" in fmt and not _valid_font(fmt["font"]))
                    or ("fontZh" in fmt and not _valid_font(fmt["fontZh"]))
                    or ("color" in fmt and not is_color(fmt["color"]))
                    or ("italic" in fmt and not isinstance(fmt["italic"], bool))
                    or any(k in fmt and (type(fmt[k]) not in (int, float) or not lo <= fmt[k] <= hi)
                           for k, lo, hi in (("size", 1, 512), ("weight", 100, 900), ("spacing", -10, 50)))):
                errors.append("文字位置或排版参数无效")
                break


def _node_check(w, errors):
    """统一 Node 公共字段（所有部件通用的变换与状态）：全部可选，写了就得类型对。
    rotation 度数绕部件中心；visible=false 渲染器不画；locked 目前只有编辑器消费。"""
    rules = w.get("rules", [])
    if not isinstance(rules, list) or len(rules) > 16:
        errors.append("条件规则需要数组，最多 16 条")
    else:
        for rule in rules:
            if not isinstance(rule, dict) or not isinstance(rule.get("metric"), str) or not rule["metric"]:
                errors.append("条件规则缺少指标")
                continue
            if rule.get("op") not in ("<", "<=", "=", ">=", ">", "!=", "missing"):
                errors.append("条件比较方式无效")
            if rule.get("effect") not in ("tint", "pulse", "glow", "hide", "warn", "show"):
                errors.append("触发效果无效")
            if type(rule.get("value")) not in (int, float) or not -1e12 <= rule["value"] <= 1e12:
                errors.append("条件阈值无效")
            if "color" in rule and not is_color(rule["color"]):
                errors.append("条件颜色无效")
    _typography_check(w, errors)
    if "fontFamily" in w and not _valid_font(w["fontFamily"]):
        errors.append("部件字体名称无效")
    if "fontZh" in w and not _valid_font(w["fontZh"]):
        errors.append("部件中文字体名称无效")
    if "group" in w and not isinstance(w["group"], str):
        errors.append("group 必须是字符串路径")
    for key in ("w", "h"):
        if key in w and (type(w[key]) is not int or w[key] <= 0):
            errors.append(f"{key} 需要正整数")
    r = w.get("rotation")
    if r is not None and (not isinstance(r, (int, float)) or isinstance(r, bool)
                          or not -360 <= r <= 360):
        errors.append(f"rotation 需要是 -360~360 的数字（现在是 {r!r}）")
    for k in ("visible", "locked"):
        v = w.get(k)
        if v is not None and not isinstance(v, bool):
            errors.append(f"{k} 需要是 true / false（现在是 {v!r}）")


def _groups_check(cfg, errors):
    """组显示名表（cfg.groups）：路径 → 名字，纯编辑器层组织信息，渲染器不读。"""
    groups = cfg.get("groups")
    if groups is None:
        return
    if not isinstance(groups, dict) or not all(
            isinstance(k, str) and isinstance(v, str) and v for k, v in groups.items()):
        errors.append(f"groups 需要是 {{组路径: 显示名}} 的非空字符串映射（现在是 {groups!r}）")


def _canvas_check(cfg, errors):
    """画布与内边距。返回 (内容宽, 内容高, 垂直内边距×2)。"""
    canvas = cfg.get("canvas", {})
    width, height = canvas.get("w"), canvas.get("h")
    if canvas.get("language", "zh") not in ("zh", "en"):
        errors.append("画布标签语言只能是 zh 或 en")
    if not width or not height:
        errors.append("canvas.w / canvas.h 必须设置，OBS 源尺寸要用它")

    pad = canvas.get("padding", [12, 24])
    if (not isinstance(pad, list) or len(pad) != 2
            or not all(isinstance(v, int) and 0 <= v <= 200 for v in pad)):
        errors.append(f"canvas.padding 必须是 [垂直, 水平] 两个 0~200 的整数（现在是 {pad!r}）")
        pad = [12, 24]

    # 主题：字符串 = 内置主题名（渲染器解析，未知名回退默认，这里不卡死清单）；
    # 对象 = 自定义色板，值必须是颜色。
    if "font" in canvas and not _valid_font(canvas["font"]):
        errors.append("画布字体名称无效")
    if "fontZh" in canvas and not _valid_font(canvas["fontZh"]):
        errors.append("画布中文字体名称无效")
    for key, maximum in (("radius", 100), ("motion", 2000)):
        if key in canvas and (type(canvas[key]) is not int or not 0 <= canvas[key] <= maximum):
            errors.append(f"{key} 需要 0~{maximum} 的整数")
    if "interval" in canvas and (type(canvas["interval"]) is not int or not 200 <= canvas["interval"] <= 10000):
        errors.append("采样间隔需要 200~10000 毫秒的整数")
    if type(canvas.get("fps", 25)) is not int or canvas.get("fps", 25) not in (0, 15, 25, 30, 60):
        errors.append("动画帧率无效")
    theme = canvas.get("theme")
    if theme is not None:
        if isinstance(theme, dict):
            bad = {k: v for k, v in theme.items() if not is_color(v)}
            if bad:
                errors.append(f"canvas.theme 色板的值需要形如 #rrggbb 的颜色（{bad}）")
        elif not isinstance(theme, str) or not theme:
            errors.append(f"canvas.theme 需要主题名或色板对象（现在是 {theme!r}）")
    return width, height, pad[0] * 2


def _prompt_check(cfg, errors, free, width=None, height=None):
    """顶部提示行。流式：有 prompt 才占高，字号非法报错并按默认 19px 算。
    自由画布：不占高，但写了 x/y 就得是非负整数且不越画布的界（与部件同口径）。"""
    p = cfg.get("prompt")
    if not p:
        return 0
    _typography_check(p, errors)
    size = p.get("size", 19)
    if not isinstance(size, int) or not 8 <= size <= 60:
        errors.append(f"prompt.size 必须是 8~60 的整数（现在是 {size!r}）")
        size = 19
    if free:
        for k, dim, lim in (("x", "宽", width), ("y", "高", height)):
            v = p.get(k)
            if v is None:
                continue
            if not isinstance(v, int) or isinstance(v, bool) or v < 0:
                errors.append(f"prompt.{k} 需要非负整数（现在是 {v!r}）")
            elif lim and v >= lim:
                errors.append(f"prompt.{k}={v} 在画布{dim} {lim} 之外")
        return 0
    # 量测口径与部件一致：字号行高 1.2 + margin 10
    return round(size * 1.2) + 10


def check(cfg, reg=None, plan=None):
    """返回 {"errors": [...], "warnings": [...], "est_height": px}。errors 非空表示会被裁切。

    canvas.mode=free（自由画布）时不做纵向堆叠预算，改为检查每个部件的
    x/y 定位与画布边界；流式模式维持原有堆叠高度预算。
    """
    if reg is None:
        from . import registry
        reg = registry.load()
    errors, warnings = [], []

    width, height, pad_v = _canvas_check(cfg, errors)
    _groups_check(cfg, errors)
    free = isinstance(cfg.get("canvas"), dict) and cfg["canvas"].get("mode") == "free"
    prompt_h = _prompt_check(cfg, errors, free, width, height)
    used = 0 if free else pad_v + prompt_h
    known = _known_paths(reg)
    referenced = []

    for i, w in enumerate(refs.widget_list(cfg)):
        entry = widgets.get(w.get("type") if isinstance(w, dict) else None)
        if entry is None:
            errors.append(f"第 {i+1} 个部件 type={w.get('type') if isinstance(w, dict) else w!r} "
                          f"不认识，会被直接跳过")
            referenced += refs.iter_refs(w)
            continue
        w_errors, w_warnings = [], []
        _node_check(w, w_errors)
        entry["validate"](w, w_errors, w_warnings)
        errors += [f"第 {i+1} 个部件（{w.get('type')}）：{e}" for e in w_errors]
        warnings += [f"第 {i+1} 个部件（{w.get('type')}）：{e}" for e in w_warnings]
        if not free:
            used += entry["height"](w)
        referenced += refs.iter_refs(w)

        if free:
            x, y = w.get("x"), w.get("y")
            if not isinstance(x, int) or not isinstance(y, int) or x < 0 or y < 0:
                errors.append(f"第 {i+1} 个部件（{w.get('type')}）：自由画布需要非负整数 x / y"
                              f"（现在是 {x!r}, {y!r}）")
                continue
            ww = w.get("w")
            if width and x >= width:
                errors.append(f"第 {i+1} 个部件（{w.get('type')}）：x={x} 在画布宽 {width} 之外")
            elif width and isinstance(ww, int) and x + ww > width:
                warnings.append(f"第 {i+1} 个部件（{w.get('type')}）：右缘 {x + ww} 超出画布宽 {width}")
            if height and y >= height:
                errors.append(f"第 {i+1} 个部件（{w.get('type')}）：y={y} 在画布高 {height} 之外")

    for node in refs.iter_composites(refs.widget_list(cfg)):
        warnings.append(f"{node} 没有 unit，会显示成裸数字（没有单位）")

    unknown = sorted({p for p in referenced if p not in known})
    if unknown:
        errors.append("版式引用了注册表里不存在的路径：" + ", ".join(unknown))

    if not free and height and used > height:
        errors.append(f"内容预估高 {used}px 超过 canvas.h {height}px，"
                      f"底部会被裁掉约 {used - height}px（body 是 overflow:hidden）")

    if plan and not plan.get("fits", True):
        warnings.append(f"版式需要的传感器最坏占 {plan['worst_bytes']} 字节，"
                        f"超过可用的 {plan['usable']}：从第 {plan['truncated_at']+1} 个起会被 AIDA64 截断")

    return {"errors": errors, "warnings": warnings, "est_height": used,
            "canvas_w": width, "canvas_h": height, "widgets": len(list(refs.widget_list(cfg))),
            "referenced": sorted(set(referenced)), "unknown": unknown, "ok": not errors}
