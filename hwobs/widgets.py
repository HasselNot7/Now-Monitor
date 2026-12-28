"""部件注册表：版式 schema v2 的行级定义，每种显示部件在这里登记一项。

v1 的问题：cards/chips 的解剖结构焊死在 monitor.html 和 layout.py 两处，
高度常量（CARD_H=66 等）是从 CSS 手抄的 —— 用户一改字号或画布，校验器就
开始撒谎，而"加一种部件"要同时改 Python 校验器、HTML 渲染器、管理页编辑器。

v2 的约定：
- 每种部件在这里登记：label/icon/summary（管理页展示用）、defaults（含默认
  几何）、height()（按配置算占高）、validate()（部件自己的结构检查）。
  layout.check 只做遍历和全局检查。
- monitor.html 里有同名 JS 部件工厂（makeCards/makeChips/...），
  两边以 type 字符串为契约；渲染器按配置内联应用几何与样式，CSS 只留兜底值。
- style_schema 同时是两件事的单一来源：/api/widgets/meta 把它吐给管理页，
  编辑器据此自动生成「外观」控件；_style_check 按它校验用户写的 style。
  新增一个样式键 = schema 加一行，校验和编辑器控件同时到位。
"""

import math
import re

from . import refs

COLOR_RX = re.compile(r"^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


def is_color(v):
    return isinstance(v, str) and bool(COLOR_RX.match(v))


def _int_in(w, key, default, lo, hi):
    v = w.get(key, default)
    return v if isinstance(v, int) and lo <= v <= hi else default


def _line_h(px):
    """等宽字体默认行高的量测口径：1.2 × 字号，取整。"""
    return round(px * 1.2)


# --- style：组件外观覆盖（渲染器 applyStyle 消费） ----------------------------
# 每个部件按自身渲染器真正消费的键组装 style_schema，不展示无效色键或空开关。
# bg.* 让任意组件长出"卡片底"：底色 + 不透明度 + 圆角 + 内边距 + 描边。

_DEFAULT_COLOR_LABELS = {
    "color": "文字颜色",
    "label": "名字 / 标签颜色",
    "accent": "强调色（条 / 曲线 / 圆环）",
    "high": "告警色",
    "dim": "次要 / 线条颜色",
    "track": "底轨颜色",
    "secondary": "第二强调色",
}

OPACITY_FIELD = {
    "key": "opacity", "label": "不透明度", "type": "range",
    "min": 0.05, "max": 1, "step": 0.05, "default": 1,
}

BG_STYLE = [
    {"key": "bg.color", "label": "底色（留空 = 无背景）", "type": "color"},
    {"key": "bg.alpha", "label": "底色不透明度 %", "type": "range",
     "min": 0, "max": 100, "step": 5, "default": 85},
    {"key": "bg.radius", "label": "圆角 px", "type": "int", "min": 0, "max": 100, "default": 12},
    {"key": "bg.padding", "label": "内边距 px", "type": "int", "min": 0, "max": 100, "default": 0},
    {"key": "bg.border", "label": "描边宽度 px", "type": "int", "min": 0, "max": 12, "default": 0},
    {"key": "bg.border_color", "label": "描边颜色", "type": "color"},
]


def _style_field(key, label, typ, **extra):
    return {"key": key, "label": label, "type": typ, **extra}


def _gradient_fields(default_on=False, label="启用渐变色带"):
    return [
        _style_field("gradient", label, "bool", default=default_on),
        _style_field("middle", "渐变中间色", "color"),
        _style_field("stops", "渐变色带", "stops"),
    ]


def _build_style(colors=(), *, bg=True, opacity=True, extra=None):
    out = []
    for item in colors:
        if isinstance(item, tuple):
            key, label = item
        else:
            key, label = item, _DEFAULT_COLOR_LABELS[item]
        out.append({"key": key, "label": label, "type": "color"})
    if opacity:
        out.append(OPACITY_FIELD)
    if bg:
        out.extend(BG_STYLE)
    if extra:
        out.extend(extra)
    return out


COMMON_STYLE = _build_style(["color", "label", "accent", "high", "dim"])

RANGE_PROPS = [
    {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
    {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 0},
]

ALIGN_PROP = {
    "key": "align", "label": "对齐方式", "type": "select",
    "options": ["left", "center", "right"], "default": "left",
}


def _check_range(w, errors):
    mn = w.get("min")
    if mn is not None and (type(mn) is not int or not -1000 <= mn <= 1000000):
        errors.append("量程下限需要 -1000~1000000 的整数")
    cap = w.get("ceiling")
    if cap is not None and (type(cap) is not int or not 0 <= cap <= 1000000):
        errors.append("量程上限需要 0~1000000 的整数")


def _check_align(w, errors):
    if w.get("align") not in (None, "left", "center", "right"):
        errors.append(f"对齐方式只支持 left / center / right（现在是 {w.get('align')!r}）")


def _check_series_items(metrics_dict, errors, *, allow_range=False):
    items = (metrics_dict or {}).get("metrics") if isinstance(metrics_dict, dict) else None
    if not isinstance(items, list):
        return
    for n, item in enumerate(items, 1):
        if not isinstance(item, dict):
            continue
        if "color" in item and item["color"] not in (None, "") and not is_color(item["color"]):
            errors.append(f"第 {n} 项自定义颜色无效（需要 #rrggbb）")
        if allow_range:
            mn = item.get("min")
            if mn is not None and (not isinstance(mn, (int, float)) or isinstance(mn, bool) or not -1000 <= mn <= 1000000):
                errors.append(f"第 {n} 项量程下限无效")
            cap = item.get("ceiling")
            if cap is not None and (not isinstance(cap, (int, float)) or isinstance(cap, bool) or not 0 <= cap <= 1000000):
                errors.append(f"第 {n} 项量程上限无效")


def _style_check(schema, style, errors, warnings):
    """按 schema 校验一份 style dict。schema 里没有的键警告忽略，不报错。
    schema 的 key 用点路径（bg.color），style 里对应的是嵌套对象。"""
    if style is None:
        return
    if not isinstance(style, dict):
        errors.append(f"style 必须是对象（现在是 {style!r}）")
        return
    known_top = {f["key"].split(".")[0] for f in schema}
    for f in schema:
        node = style
        for p in f["key"].split("."):
            if isinstance(node, dict) and p in node:
                node = node[p]
            else:
                node = None
                break
        if node is None:
            continue
        v = node
        typ = f["type"]
        if typ == "color":
            if not is_color(v):
                errors.append(f"style.{f['key']} 需要形如 #rrggbb 的颜色（现在是 {v!r}）")
        elif typ == "range":
            if not isinstance(v, (int, float)) or isinstance(v, bool) \
                    or not f.get("min", 0) <= v <= f.get("max", 1):
                errors.append(f"style.{f['key']} 需要在 {f.get('min')}~{f.get('max')} 之间（现在是 {v!r}）")
        elif typ == "int":
            if not isinstance(v, int) or isinstance(v, bool) \
                    or not f.get("min", 0) <= v <= f.get("max", 999):
                errors.append(f"style.{f['key']} 需要是 {f.get('min')}~{f.get('max')} 的整数（现在是 {v!r}）")
        elif typ == "bool":
            if not isinstance(v, bool):
                errors.append(f"style.{f['key']} 需要是 true / false（现在是 {v!r}）")
        elif typ == "stops":
            if not isinstance(v, list) or not 2 <= len(v) <= 8:
                errors.append(f"style.{f['key']} 需要包含 2~8 个色标节点")
            else:
                for stop in v:
                    if (not isinstance(stop, list) or len(stop) != 2
                            or not isinstance(stop[0], (int, float)) or isinstance(stop[0], bool)
                            or not 0 <= stop[0] <= 100
                            or not is_color(stop[1])):
                        errors.append(f"style.{f['key']} 每个节点需要是 [0~100, '#rrggbb']")
                        break
    unknown = sorted(set(style) - known_top)
    if unknown:
        warnings.append("style 里不认识的键（会被忽略）：" + ", ".join(unknown))


def _metric(w, errors, kind):
    if not isinstance(w.get("metric"), str) or not w.get("metric"):
        errors.append(f"{kind} 部件必须有 metric")


# --- cards：现代指标卡片网格 --------------------------------------------------
# 标题（可选图标）+ 大数字 + 细进度条 + 平滑面积曲线 + 次要行；
# 默认现代卡片底板与描边，可随时切回无底板或复古 [ ] 括号风。

CARDS_PROPS = [
    {"key": "cols", "label": "列数", "type": "int", "min": 1, "max": 32, "default": 4},
    {"key": "gap", "label": "卡片间距 px", "type": "int", "min": 0, "max": 400, "default": 14},
    {"key": "item_height", "label": "卡片最小高度 px", "type": "int", "min": 24, "max": 400, "default": 84},
]

CARD_STYLE = _build_style([
    ("color", "数值颜色"),
    ("label", "标题颜色"),
    ("accent", "进度与曲线色"),
    ("high", "告警色"),
    ("dim", "次要信息色"),
    ("track", "轨道底色"),
], extra=[
    _style_field("card_surface", "现代卡片底板与描边", "bool", default=True),
    _style_field("card_radius", "卡片圆角 px", "int", min=0, max=28, default=12),
    _style_field("brackets", "复古 [ ] 括号进度条", "bool", default=False),
    _style_field("title_size", "标题字号 px", "int", min=8, max=40, default=14),
    _style_field("value_size", "数值字号 px", "int", min=10, max=48, default=20),
    _style_field("bar_h", "条粗 px", "int", min=2, max=20, default=6),
    _style_field("bar_radius", "进度条圆角 px", "int", min=0, max=20, default=6),
    _style_field("spark_w", "迷你曲线宽 px", "int", min=40, max=300, default=76),
    _style_field("spark_h", "迷你曲线高 px", "int", min=10, max=60, default=22),
    _style_field("spark_bg", "迷你曲线底盒", "bool", default=False),
    _style_field("smooth", "迷你曲线平滑", "bool", default=True),
])


def cards_height(w):
    items = w.get("items") or []
    cols = max(1, _int_in(w, "cols", 4, 1, 32))
    ih = _int_in(w, "item_height", 84, 24, 400)
    rows = math.ceil(len(items) / cols) if items else 0
    gap = _int_in(w, "gap", 14, 0, 400)
    return rows * ih + max(0, rows - 1) * gap


def cards_validate(w, errors, warnings):
    items = w.get("items")
    if not isinstance(items, list):
        errors.append("cards 的 items 必须是数组")
        return
    cols = w.get("cols", 4)
    if not isinstance(cols, int) or cols < 1:
        errors.append(f"cols 必须 ≥ 1（现在是 {cols!r}）")
    elif items and len(items) % cols:
        warnings.append(f"有 {len(items)} 张卡片但 cols={cols}，"
                        f"最后一行不满 {cols - len(items) % cols} 张")
    gap = w.get("gap", 14)
    if type(gap) is not int or not 0 <= gap <= 400:
        errors.append("卡片间距必须是 0~400 的整数")
    ih = w.get("item_height", 84)
    if not isinstance(ih, int) or not 24 <= ih <= 400:
        errors.append(f"item_height 必须是 24~400 的整数（现在是 {ih!r}）")
    if any(not isinstance(c, dict) or not isinstance(c.get("key"), str) or not c["key"] for c in items):
        errors.append("每张卡片都需要非空的 key")
        return
    keys = [c["key"] for c in items]
    dup = sorted({k for k in keys if keys.count(k) > 1})
    if dup:
        errors.append(f"卡片 key 重复：{', '.join(map(str, dup))}（渲染按 key 索引，重复会互相覆盖）")
    _style_check(CARD_STYLE, w.get("style"), errors, warnings)


# --- chips：现代指标胶囊行 ----------------------------------------------------
# 支持 pill（胶囊）/ soft（柔卡）/ plain（极简分隔）三种样式、状态微圆点与自动换行。

CHIPS_PROPS = [
    {"key": "variant", "label": "样式（胶囊 / 柔卡 / 极简）", "type": "select",
     "options": ["pill", "soft", "plain"], "default": "pill"},
    {"key": "font", "label": "字号 px", "type": "int", "min": 9, "max": 36, "default": 13},
    {"key": "wrap", "label": "自动换行", "type": "bool", "default": True},
    {"key": "fit", "label": "单行防溢出", "type": "select",
     "options": ["shrink", "none"], "default": "shrink"},
]

CHIPS_STYLE = _build_style([
    ("color", "数值颜色"),
    ("label", "名称颜色"),
    ("accent", "圆点颜色"),
    ("high", "告警色"),
    ("track", "胶囊底色"),
], extra=[
    _style_field("dot", "状态微圆点", "bool", default=True),
    _style_field("gap", "间距 px", "int", min=0, max=48, default=8),
    _style_field("radius", "胶囊圆角 px", "int", min=0, max=50, default=24),
])


def chips_height(w):
    font = _int_in(w, "font", 13, 8, 40)
    margin = _int_in(w, "margin_top", 0, 0, 200)
    pad = 10 if w.get("variant", "pill") != "plain" else 0
    return _line_h(font) + pad + margin


def chips_validate(w, errors, warnings):
    items = w.get("items")
    if not isinstance(items, list):
        errors.append("chips 的 items 必须是数组")
    elif any(not isinstance(ref if isinstance(ref, str) else ref.get("metric") if isinstance(ref, dict) else None, str)
             for ref in items):
        errors.append("小指标行中的每项都需要指标路径")
    if w.get("variant") not in (None, "pill", "soft", "plain"):
        errors.append(f"chips.variant 只支持 pill / soft / plain（现在是 {w.get('variant')!r}）")
    fit = w.get("fit", "none")
    if fit not in ("none", "shrink"):
        errors.append(f"fit 只支持 none / shrink（现在是 {fit!r}）")
    _style_check(CHIPS_STYLE, w.get("style"), errors, warnings)


# --- text：自定义文本行 -------------------------------------------------------
# 正文里 {输出路径} 会被替换成格式化后的值；引用由 refs.iter_refs 统一收集。

TEXT_STYLE = _build_style([
    ("color", "读数颜色"),
    ("dim", "正文颜色"),
])

TEXT_PROPS = [ALIGN_PROP]


def text_height(w):
    size = _int_in(w, "size", 19, 8, 60)
    margin = _int_in(w, "margin_top", 0, 0, 200)
    return _line_h(size) + margin


def text_validate(w, errors, warnings):
    if not isinstance(w.get("text"), str) or not w.get("text"):
        errors.append("text 部件必须有非空的 text 字符串")
    _check_align(w, errors)
    _style_check(TEXT_STYLE, w.get("style"), errors, warnings)


# --- stat / progress / html：自由画布部件 ------------------------------------
# 只在 canvas.mode=free 下有意义（x/y 定位）；height() 仅在流式兜底用。

STAT_STYLE = _build_style([
    ("color", "数字颜色"),
    ("dim", "标签与单位色"),
    ("high", "告警色"),
])

STAT_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "label", "label": "名字（可空）", "type": "text"},
    {"key": "size", "label": "字号 px", "type": "int", "min": 8, "max": 80, "default": 26},
    {"key": "show_peak", "label": "显示本次峰值", "type": "bool", "default": False},
    ALIGN_PROP,
]


def stat_height(w):
    return _line_h(_int_in(w, "size", 26, 8, 80))


def stat_validate(w, errors, warnings):
    _metric(w, errors, "stat")
    _check_align(w, errors)
    _style_check(STAT_STYLE, w.get("style"), errors, warnings)


PROGRESS_STYLE = _build_style([
    ("accent", "进度颜色"),
    ("high", "告警色"),
    ("track", "轨道颜色"),
], extra=[
    _style_field("radius", "圆角 px", "int", min=0, max=50, default=4),
] + _gradient_fields(False, "启用渐变填充"))

# N2（D3-A）：orientation="v" 竖条长吃几何 h、粗吃几何 w —— 箱即条、所见即选框，
# 与 divider「横 w 竖 h」的长度惯例对齐；横条的 height 属性（条粗）竖向下不参与。
PROGRESS_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "orientation", "label": "方向", "type": "select",
     "options": ["h", "v"], "default": "h"},
] + RANGE_PROPS


def progress_height(w):
    if w.get("orientation") == "v":
        return _int_in(w, "h", 40, 1, 2000)
    return _int_in(w, "height", 10, 4, 100)


def progress_validate(w, errors, warnings):
    _metric(w, errors, "progress")
    if w.get("orientation") not in (None, "h", "v"):
        errors.append(f"progress.orientation 只支持 h / v（现在是 {w.get('orientation')!r}）")
    _check_range(w, errors)
    _style_check(PROGRESS_STYLE, w.get("style"), errors, warnings)


def html_height(w):
    return _int_in(w, "h", 60, 10, 2000)


def html_validate(w, errors, warnings):
    if not isinstance(w.get("html"), str) or not w.get("html"):
        errors.append("html 部件必须有非空的 html")
    _style_check(COMMON_STYLE, w.get("style"), errors, warnings)


# --- gauge：环形仪表 ----------------------------------------------------------
# 高度 = 圆环直径 +（带标签时）标签行 20；与 monitor.html makeGauge 同口径。

GAUGE_STYLE = _build_style([
    ("color", "读数与指针色"),
    ("accent", "圆环颜色"),
    ("high", "告警色"),
    ("dim", "标签颜色"),
    ("track", "轨道颜色"),
], extra=[
    _style_field("show_value", "圆环中央显示数值", "bool", default=True),
    _style_field("show_needle", "中心指针线（half 上半环仪表惯例）", "bool", default=False),
    _style_field("round_cap", "圆角端点", "bool", default=False),
])

# N2（D6）：arc="half" = 上半环 180°，直播指针仪表惯例朝上；虚线 9 点钟顺时针扫到 3 点钟。
GAUGE_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "label", "label": "标签（圆环下小字，可空）", "type": "text"},
    {"key": "size", "label": "大小 px", "type": "int", "min": 48, "max": 600, "default": 120},
    {"key": "ring", "label": "环宽 px", "type": "int", "min": 2, "max": 40, "default": 10},
    {"key": "arc", "label": "弧形", "type": "select",
     "options": ["full", "half"], "default": "full"},
] + RANGE_PROPS


def gauge_height(w):
    size = _int_in(w, "size", 120, 48, 600)
    h = size // 2 if w.get("arc") == "half" else size
    return h + (20 if w.get("label") else 0)


def gauge_validate(w, errors, warnings):
    _metric(w, errors, "gauge")
    if w.get("arc") not in (None, "full", "half"):
        errors.append(f"gauge.arc 只支持 full / half（现在是 {w.get('arc')!r}）")
    ring = w.get("ring")
    if ring is not None and (not isinstance(ring, int) or not 2 <= ring <= 40):
        errors.append("gauge.ring（环宽）必须是 2~40 的整数")
    _check_range(w, errors)
    _style_check(GAUGE_STYLE, w.get("style"), errors, warnings)


# --- spark：独立迷你曲线（自由画布） ------------------------------------------
# 画布面积图：默认 fill 填充曲线下方，fill=false 画纯线。颜色走 style.accent/high。

SERIES_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "samples", "label": "采样秒数", "type": "int", "min": 10, "max": 300, "default": 30},
]

SPARK_PROPS = SERIES_PROPS + RANGE_PROPS


def spark_height(w):
    return _int_in(w, "h", 32, 12, 200)


def spark_validate(w, errors, warnings):
    _metric(w, errors, "spark")
    samples = w.get("samples")
    if samples is not None and (not isinstance(samples, int) or not 10 <= samples <= 300):
        errors.append("spark.samples（采样秒数）必须是 10~300 的整数")
    _check_range(w, errors)
    _style_check(SPARK_STYLE, w.get("style"), errors, warnings)


# --- bars：柱状条原子件（自由画布） --------------------------------------------
# 卡片内嵌迷你曲线的独立形态：canvas 柱状直方图（1px 缝隙，窗口内峰值定标）。
# 与 spark（面积图）是两个部件、两种观感；颜色走 style.accent/high。

def bars_height(w):
    return _int_in(w, "h", 32, 12, 200)


BARS_STYLE = _build_style([
    ("accent", "柱体颜色"),
    ("high", "告警色"),
], extra=[
    _style_field("auto_scale", "自动缩放 Y 轴（关 = 固定量程）", "bool", default=False),
    _style_field("radius", "柱顶圆角 px", "int", min=0, max=20, default=2),
] + _gradient_fields(False, "启用纵向渐变"))


def bars_validate(w, errors, warnings):
    _metric(w, errors, "bars")
    samples = w.get("samples")
    if samples is not None and (not isinstance(samples, int) or not 10 <= samples <= 300):
        errors.append("bars.samples（采样秒数）必须是 10~300 的整数")
    _check_range(w, errors)
    _style_check(BARS_STYLE, w.get("style"), errors, warnings)


SPARK_STYLE = _build_style([
    ("accent", "曲线颜色"),
    ("high", "告警色"),
    ("label", "峰值字色"),
], extra=[
    _style_field("smooth", "平滑曲线（关 = 硬折线）", "bool", default=True),
    _style_field("auto_scale", "自动缩放 Y 轴（关 = 固定量程）", "bool", default=False),
    _style_field("fill", "填充曲线下面积", "bool", default=True),
    _style_field("gradient", "面积柔和渐变（关 = 纯色透明）", "bool", default=True),
    _style_field("grid", "参考虚线", "bool", default=False),
    _style_field("line_width", "线宽 px", "int", min=1, max=6, default=2),
    _style_field("show_peak", "右上角窗口峰值", "bool", default=False),
])


# --- panel：纯背景面板（自由画布） --------------------------------------------
# 没有数据，只是一块可调底色/圆角/描边的矩形：垫在其他部件后面，用户自己拼卡片。

PANEL_STYLE = [
    _style_field("accent", "条纹强调色（仅 stripe 材质）", "color"),
    OPACITY_FIELD,
    _style_field("bg.color", "底色（留空使用默认纯色）", "color"),
    _style_field("bg.alpha", "底色不透明度 %", "range", min=0, max=100, step=5, default=100),
    _style_field("bg.radius", "圆角 px", "int", min=0, max=100, default=12),
    _style_field("bg.border", "描边宽度 px", "int", min=0, max=12, default=0),
    _style_field("bg.border_color", "描边颜色", "color"),
]


def panel_height(w):
    return _int_in(w, "h", 100, 10, 2000)


def panel_validate(w, errors, warnings):
    _validate_fields(w, errors, warnings)


# --- value：数值组原子件（自由画布） ------------------------------------------
# 卡片大数字/小字行与 chips 的原子形态：一组指标 + 分隔符 + 可选注册表名字。
# 与 cards 的 value/sub 用同一套组定义（metrics/sep/unit_policy），SlotEditor 直接可编辑。

VALUE_STYLE = _build_style([
    ("color", "数值颜色"),
    ("label", "名称颜色"),
    ("high", "告警色"),
])

VALUE_PROPS = [ALIGN_PROP]


def value_height(w):
    return _line_h(_int_in(w, "size", 19, 8, 60))


def value_validate(w, errors, warnings):
    metrics = w.get("metrics")
    if not isinstance(metrics, dict) or not isinstance(metrics.get("metrics"), list) \
            or not metrics["metrics"]:
        errors.append("value 部件必须有非空的 metrics 组（{metrics: [...]}）")
    show_name = w.get("show_name")
    if show_name is not None and not isinstance(show_name, bool):
        errors.append(f"value.show_name 需要是 true / false（现在是 {show_name!r}）")
    _check_align(w, errors)
    _style_check(VALUE_STYLE, w.get("style"), errors, warnings)


# --- Phase 2：数据属性 schema（props_schema） ---------------------------------
# 与 style_schema 对偶：style_schema 管「外观」，props_schema 管「内容/行为」。
# 编辑器的属性面板按它自动生成控件（editors.tsx 的 PropsEditor），加一种简单部件
# 不再需要为它手写 Inspector 控件。复杂件（cards/value）继续用手写编辑器。

ICON_NAMES = [
    "cpu", "gpu", "temp", "flame", "power", "bolt", "fan", "gauge", "pulse",
    "wifi", "net", "upload", "download", "disk", "ram", "clock", "alert",
    "shield", "screen", "liquid",
]

ICON_PROPS = [
    {"key": "name", "label": "图标", "type": "select", "options": ICON_NAMES, "default": "cpu"},
    {"key": "size", "label": "大小 px", "type": "int", "min": 12, "max": 200, "default": 24},
]

IMAGE_PROPS = [
    {"key": "url", "label": "图片 URL", "type": "text"},
    {"key": "fit", "label": "适应方式", "type": "select",
     "options": ["cover", "contain", "fill"], "default": "cover"},
]

DIVIDER_PROPS = [
    {"key": "vertical", "label": "竖向", "type": "bool", "default": False},
    {"key": "thickness", "label": "线粗 px", "type": "int", "min": 1, "max": 40, "default": 2},
]

BADGE_PROPS = [
    {"key": "text", "label": "文字（支持 {cpu.usage} 插值）", "type": "text"},
    {"key": "size", "label": "字号 px", "type": "int", "min": 8, "max": 60, "default": 15},
]

ICON_STYLE = _build_style([("color", "图标颜色")])
IMAGE_STYLE = _build_style([])
DIVIDER_STYLE = _build_style(
    [("dim", "线条颜色")],
    bg=False,
    extra=[_style_field("radius", "端点圆角 px", "int", min=0, max=20, default=0)],
)


# --- icon：内置线性图标原子件 ---------------------------------------------------
# 渲染器 monitor.html 的 ICON_PATHS 是图标清单的渲染端；这里只列名字供下拉与校验。

def icon_height(w):
    return _int_in(w, "size", 24, 12, 200)


def icon_validate(w, errors, warnings):
    name = w.get("name")
    if name is not None and name not in ICON_NAMES:
        warnings.append(f"icon.name {name!r} 不在内置图标集，会回退 pulse"
                        f"（可选：{', '.join(ICON_NAMES)}）")
    _style_check(ICON_STYLE, w.get("style"), errors, warnings)


# --- image：URL 图片原子件 ------------------------------------------------------

def image_height(w):
    return _int_in(w, "h", 150, 10, 2000)


def image_validate(w, errors, warnings):
    url = w.get("url")
    if url is not None and not isinstance(url, str):
        errors.append("image.url 需要是字符串（http(s) / data: / 开头的路径）")
    elif isinstance(url, str) and url and not url.startswith(("http://", "https://", "data:", "/")):
        warnings.append("image.url 不是 http(s) / data: / 开头，OBS 里可能加载不出来")
    fit = w.get("fit", "cover")
    if fit not in ("cover", "contain", "fill"):
        errors.append(f"image.fit 只支持 cover / contain / fill（现在是 {fit!r}）")
    _style_check(IMAGE_STYLE, w.get("style"), errors, warnings)


# --- divider：分隔线原子件（横/竖，粗细与颜色可调） -----------------------------
# 横线长度走几何 w、粗细走 thickness；竖线长度走几何 h、粗细（宽）走 thickness。

def divider_height(w):
    if w.get("vertical"):
        return _int_in(w, "h", 40, 1, 2000)
    return _int_in(w, "thickness", 2, 1, 40)


def divider_validate(w, errors, warnings):
    th = w.get("thickness")
    if th is not None and (not isinstance(th, int) or isinstance(th, bool) or not 1 <= th <= 40):
        errors.append(f"divider.thickness 需要是 1~40 的整数（现在是 {th!r}）")
    _style_check(DIVIDER_STYLE, w.get("style"), errors, warnings)


# --- badge：药丸徽章原子件（{路径} 插值同 text，底色走外观 bg） -----------------

def badge_height(w):
    return _line_h(_int_in(w, "size", 15, 8, 60)) + 8


BADGE_STYLE = _build_style([
    ("color", "文字颜色"),
    ("track", "默认药丸底色"),
], extra=[
    _style_field("radius", "圆角 px", "int", min=0, max=50, default=24),
])


def badge_validate(w, errors, warnings):
    if not isinstance(w.get("text"), str) or not w.get("text"):
        errors.append("badge 部件必须有非空的 text")
    sz = w.get("size")
    if sz is not None and (type(sz) is not int or not 8 <= sz <= 60):
        errors.append("badge.size（字号）必须是 8~60 的整数")
    _style_check(BADGE_STYLE, w.get("style"), errors, warnings)


# --- light：状态灯（N3） -------------------------------------------------------
# 单指标三态圆点：常态 --bar-fill、告警 --bar-high（isHigh 判定）、缺数据壳 CSS
# .tmiss 灰点。颜色全在渲染端 CSS，这里零色键；blink 键位渲染端注释预留（D4-A）。

LIGHT_STYLE = _build_style([
    ("accent", "正常灯色"),
    ("high", "告警灯色"),
    ("label", "名称颜色"),
])

LIGHT_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "label", "label": "名字（可空）", "type": "text"},
    {"key": "size", "label": "灯径 px", "type": "int", "min": 6, "max": 64, "default": 12},
]


def light_height(w):
    s = _int_in(w, "size", 12, 6, 64)
    return max(s, _line_h(15)) if w.get("label") else s


def light_validate(w, errors, warnings):
    _metric(w, errors, "light")
    _style_check(LIGHT_STYLE, w.get("style"), errors, warnings)


# --- dynicon：动态图标（P1） ---------------------------------------------------
# 一行映射 = 一个条件 + 一个图标，自上而下首个命中生效；全不命中走 default_icon，
# 缺数据走 miss_icon（没写就用 default_icon 加 .tmiss 压暗）。图标清单与 icon 件共用
# ICON_NAMES（渲染端 icon.js 的 ICON_PATHS 是同一份 path，dynicon 直接 import）。
#
# 阈值口径（P1 拍板）：比的是**显示口径**的值 —— 原始值 ÷ 注册表 divide，不四舍五入。
# 与 warn/isHigh（按原始值）刻意不同：warn 是注册表里的作者级字段，dynicon 的行是用户
# 在面板上手填的，他的参照物是画布上显示的那个数。内置 31 个指标里只有 cpu.clock_mhz
# 带 divide（kHz→GHz），按原始值判会让「≥ 3」这类阈值永远命中且毫无提示。
# 非有限数（含字符串、null）一律算缺数据，绝不强转 —— 否则 "" == 0 会误命中 zero 行。

MAPPING_OPS = [
    {"id": ">=", "label": "≥ 阈值（含）", "needs_value": True},
    {"id": "<=", "label": "≤ 阈值（含）", "needs_value": True},
    {"id": "zero", "label": "= 0（零）", "needs_value": False},
    {"id": "nonzero", "label": "≠ 0（非零）", "needs_value": False},
]

# >= 与 <= 都含等号，所以 x == 阈值同时满足两个方向 —— 归属由行的上下顺序决定
# （谁在上谁生效），这就是 label 里写「（含）」、且不提供 > / < 的原因。
DYNICON_STYLE = _build_style([
    ("color", "常态图标色"),
    ("high", "告警图标色"),
], extra=[
    _style_field("fade", "切换淡入（时长走 --anim-ms）", "bool", default=False),
])

# mapping 是「行为」不是「观感」，所以进 props_schema：_style_check 只认
# color/range/int/bool 四种值类型（放 style_schema 会被当未知键警告掉），
# 而 PropsEditor 按 props_schema 生成控件。mapping 字段刻意不写 default、
# defaults 里也刻意不放 mapping —— 空数组写进 overlay.json 没有意义，
# 渲染端对缺键的容错见 dynicon.js。
DYNICON_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "mapping", "label": "映射（自上而下，首个命中生效）", "type": "mapping",
     "ops": MAPPING_OPS, "icons": ICON_NAMES},
    {"key": "default_icon", "label": "兜底图标（全不命中）", "type": "icon",
     "options": ICON_NAMES, "default": "pulse"},
    {"key": "miss_icon", "label": "缺数据图标（留空 = 兜底压暗）", "type": "icon",
     "options": ICON_NAMES, "allow_empty": True},
    {"key": "size", "label": "大小 px", "type": "int", "min": 12, "max": 200, "default": 24},
]


def dynicon_height(w):
    return _int_in(w, "size", 24, 12, 200)


def _mapping_rows(rows, errors, warnings, at=""):
    """映射行列表的结构校验 —— P1 dynicon 首发，P2 table 的状态图标列复用（同一套
    4 算子语义，见 MAPPING_OPS 与 dynicon.js 的 firstHit）。`at` 只是消息前缀
    （dynicon 传空串，文案与 P1 逐字相同；table 传「第 N 行的状态列：」）。
    渲染端对坏行自己跳过（不抛错、不白屏），这里负责把配置问题说清楚。"""
    ops = {o["id"]: o for o in MAPPING_OPS}
    if not isinstance(rows, list):
        errors.append(f"{at}mapping 必须是数组（现在是 {rows!r}）")
        return
    for n, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            errors.append(f"{at}第 {n} 行映射必须是对象（现在是 {row!r}）")
            continue
        op = row.get("op")
        if op not in ops:
            errors.append(f"{at}第 {n} 行映射的 op {op!r} 不认识（可选：{' / '.join(ops)}）")
        elif ops[op]["needs_value"]:
            v = row.get("value")
            if not isinstance(v, (int, float)) or isinstance(v, bool):
                errors.append(f"{at}第 {n} 行映射（{op}）需要数值阈值（现在是 {v!r}）")
        icon = row.get("icon")
        if not isinstance(icon, str) or not icon:
            errors.append(f"{at}第 {n} 行映射缺 icon（命中了也没图画）")
        elif icon not in ICON_NAMES:
            warnings.append(f"{at}第 {n} 行映射的图标 {icon!r} 不在内置图标集，会回退 pulse")
        hi = row.get("high")
        if hi is not None and not isinstance(hi, bool):
            errors.append(f"{at}第 {n} 行映射 high 需要是 true / false（现在是 {hi!r}）")


def dynicon_validate(w, errors, warnings):
    _metric(w, errors, "dynicon")
    rows = w.get("mapping")
    if rows is None:
        warnings.append("没配映射行，图标恒等于兜底（不会随数值变）")
    else:
        if not rows:
            warnings.append("没配映射行，图标恒等于兜底（不会随数值变）")
        _mapping_rows(rows, errors, warnings)
    for key in ("default_icon", "miss_icon"):
        v = w.get(key)
        if v is None:
            continue
        if not isinstance(v, str) or not v:
            errors.append(f"{key} 需要是图标名（现在是 {v!r}）")
        elif v not in ICON_NAMES:
            warnings.append(f"{key} {v!r} 不在内置图标集，会回退 pulse")
    _style_check(DYNICON_STYLE, w.get("style"), errors, warnings)


# --- table：表格（P2） ---------------------------------------------------------
# 行 = items[] 一格数据，列 = 从固定 kind 枚举里选的有序子集（cols）。数据形状刻意
# 与 cards 同族：行数组叫 items、单元格容器用 value / bar / metric / mapping —— 这四个
# 键名都已在 refs 的白名单里（GROUP_KEYS / REF_KEYS），所以引用遍历零改动。
# 反过来说，把行数组改名成 rows、把单元格容器叫 cells 就会**静默丢引用**（AIDA64 裁剪
# 清单把在用的传感器清掉，OBS 里变成 -- 且零报错，e2e567e 型事故）——见
# docs/new-widget.md「v3 立项触发条件」。
#
# 列语义（五种，全部复用既有渲染件，不新造观感）：
#   label  行名（item.label）                → .metric-label（--label-color）
#   value  数值组（GroupDef，支持 F3 的 \n/前后空格契约）→ core.js group() + .metric-value
#   bar    定标条（item.bar 指标，量程取注册表 range）→ .progress-track/.progress-fill，
#          告警色走注册表 warn（与 progress 同源，契约 1）
#   light  三态圆点（item.metric）            → .free-light/.light-dot（状态灯同一份 CSS）
#   icon   条件图标（item.metric + item.mapping，4 算子同 dynicon）→ .free-dynicon 的
#          类名级联；与 dynicon 不同的是「全不命中 = 该格留空」——表格里空格合法
#          （dynicon 只有一个格子，必须有兜底图），要"总有图"就在 mapping 末尾加一条
#          nonzero / zero 兜底行。
#
# 表头文案在渲染端 KIND_LABELS（装饰性文案，与这里同值；不参与校验）。

TABLE_KINDS = [
    {"id": "label", "label": "名字"},
    {"id": "value", "label": "数值"},
    {"id": "bar", "label": "条"},
    {"id": "light", "label": "状态灯"},
    {"id": "icon", "label": "状态图标"},
]

# 表头行高：与 table.js 的 HEAD_H 同值（两处各带互指注释，同 ANIM_MS 的纪律）
TABLE_HEAD_H = 20

TABLE_STYLE = _build_style([
    ("color", "数值颜色"),
    ("label", "行名颜色"),
    ("accent", "条与灯色"),
    ("high", "告警色"),
    ("dim", "表头与次要色"),
    ("track", "条轨道底色"),
], extra=[
    _style_field("zebra", "斑马纹（隔行加深底）", "bool", default=False),
    _style_field("bar_radius", "进度条圆角 px", "int", min=0, max=20, default=6),
])

# cols 的 default 写**字面量**（不是常量名）：check-defaults 用 ast.literal_eval 读
# props_schema 的 default 与 defaults 对账，Name 节点会让它直接抛错；两处字面量必须
# 同值，脚本规则 2 把关。校验器不再抄第三份 —— 缺 cols 时现读 WIDGETS 的 defaults。
LANGUAGE_PROP = {"key": "language", "label": "标签语言", "type": "select",
                 "options": ["auto", "zh", "en"], "default": "auto"}


TABLE_PROPS = [
    LANGUAGE_PROP,
    {"key": "cols", "label": "列（点选追加到列尾 · ✕ 移除 · ↑↓ 调序）", "type": "multiselect",
     "choices": TABLE_KINDS, "default": ["label", "value", "bar"]},
    {"key": "head", "label": "表头行", "type": "bool", "default": True},
    {"key": "row_h", "label": "行高 px", "type": "int", "min": 16, "max": 80, "default": 26},
]


def table_height(w):
    rows = w.get("items")
    n = len(rows) if isinstance(rows, list) else 0
    return n * _int_in(w, "row_h", 26, 16, 80) + (TABLE_HEAD_H if w.get("head", True) else 0)


def table_validate(w, errors, warnings):
    if w.get("language", "auto") not in LANGUAGE_PROP["options"]:
        errors.append("表头语言只能是 auto、zh 或 en")
    items = w.get("items")
    if items is None or not isinstance(items, list):
        errors.append(f"table 的 items 必须是数组（行 = 一格数据，现在是 {items!r}）")
        items = []
    elif not items:
        errors.append("table 至少要有一行（items 是空数组就没有可画的）")
    keys = [r.get("key") for r in items if isinstance(r, dict)]
    dup = sorted({k for k in keys if keys.count(k) > 1})
    if dup:
        errors.append(f"行 key 重复：{', '.join(map(str, dup))}（渲染按 key 索引单元格，重复会互相覆盖）")

    rh = w.get("row_h", 26)
    if not isinstance(rh, int) or isinstance(rh, bool) or not 16 <= rh <= 80:
        errors.append(f"row_h 必须是 16~80 的整数（现在是 {rh!r}）")
    hd = w.get("head", True)
    if not isinstance(hd, bool):
        errors.append(f"head 需要是 true / false（现在是 {hd!r}）")
    kinds = [k["id"] for k in TABLE_KINDS]
    cols = w.get("cols")
    if cols is None:
        # 缺省列从注册表 defaults 现读，不抄第二份字面量
        cols = list(WIDGETS["table"]["defaults"]["cols"])
    elif not isinstance(cols, list):
        errors.append(f"cols 必须是数组（现在是 {cols!r}）")
        cols = []
    elif not cols:
        errors.append("cols 不能是空数组：一列都没有就没有可画的")
    else:
        bad = [c for c in cols if c not in kinds]
        if bad:
            warnings.append("cols 里不认识的列会被忽略：" + ", ".join(map(str, bad))
                            + f"（可选：{' / '.join(kinds)}）")
        cols = [c for c in cols if c in kinds]

    for n, row in enumerate(items, 1):
        if not isinstance(row, dict):
            errors.append(f"第 {n} 行必须是对象（现在是 {row!r}）")
            continue
        if not isinstance(row.get("key"), str) or not row.get("key"):
            errors.append(f"第 {n} 行缺 key（渲染按 key 索引单元格，没有就互相覆盖）")
        miss = []
        if "label" in cols and not isinstance(row.get("label"), str):
            miss.append("label（名字列）")
        if "value" in cols and not isinstance(row.get("value"), dict):
            miss.append("value（数值列）")
        if "bar" in cols and not isinstance(row.get("bar"), str):
            miss.append("bar（条列）")
        if "light" in cols and not isinstance(row.get("metric"), str):
            miss.append("metric（状态灯列）")
        if "icon" in cols:
            if not isinstance(row.get("metric"), str):
                miss.append("metric（状态图标列）")
            elif not row.get("mapping"):
                miss.append("mapping（状态图标列的映射行）")
            else:
                _mapping_rows(row["mapping"], errors, warnings, at=f"第 {n} 行的状态列：")
        if miss:
            warnings.append(f"第 {n} 行缺 {', '.join(miss)}，那一格会留空")
    _style_check(TABLE_STYLE, w.get("style"), errors, warnings)


# --- stackbar：堆叠条（N3） ----------------------------------------------------
# 长吃几何 w、粗吃 height 属性（与 progress 横条同口径）；metrics 组复用 GroupDef
# （refs.GROUP_KEYS 已含 "metrics"，引用遍历零新增）。段配色渲染端派生（D1-A）。

STACKBAR_STYLE = _build_style([
    ("accent", "默认色相种子"),
    ("track", "轨道底色"),
], extra=[
    _style_field("radius", "圆角 px", "int", min=0, max=50, default=4),
])


def stackbar_height(w):
    return _int_in(w, "height", 12, 4, 100)


def stackbar_validate(w, errors, warnings):
    metrics = w.get("metrics")
    if not isinstance(metrics, dict) or not isinstance(metrics.get("metrics"), list) \
            or not metrics["metrics"]:
        errors.append("stackbar 部件必须有非空的 metrics 组（{metrics: [...]}）")
    else:
        # pair/diff 是组合值（无单值 metric），渲染端 dig 取不到 → 段宽按 0，只警告不拦
        odd = [i for i, m in enumerate(metrics["metrics"], 1)
               if isinstance(m, dict) and (m.get("pair") or m.get("diff"))]
        if odd:
            warnings.append(f"stackbar 第 {', '.join(map(str, odd))} 项是 pair/diff 组合值，"
                            "取不到单值，段宽会按 0 处理（建议换单指标）")
        _check_series_items(metrics, errors, allow_range=False)
    _style_check(STACKBAR_STYLE, w.get("style"), errors, warnings)


# --- multispark：多指标对比曲线 / 上下镜像波形 ---------------------------------
# metrics 组复用 GroupDef（refs.GROUP_KEYS 已含 "metrics"，引用遍历零改动）。

MULTISPARK_PROPS = [
    {"key": "samples", "label": "采样秒数", "type": "int", "min": 10, "max": 300, "default": 45},
    {"key": "mode", "label": "模式（叠层 / 镜像）", "type": "select",
     "options": ["overlay", "mirror"], "default": "overlay"},
] + RANGE_PROPS

MULTISPARK_STYLE = _build_style([
    ("color", "图例数值色"),
    ("dim", "图例名称与虚线"),
    ("accent", "默认曲线 1 色"),
], extra=[
    _style_field("smooth", "平滑曲线（关 = 硬折线）", "bool", default=True),
    _style_field("auto_scale", "自动缩放 Y 轴（关 = 固定量程）", "bool", default=False),
    _style_field("fill", "面积填充", "bool", default=True),
    _style_field("gradient", "面积柔和渐变（关 = 纯色透明）", "bool", default=True),
    _style_field("grid", "参考虚线", "bool", default=True),
    _style_field("legend", "顶部图例与当前值", "bool", default=True),
    _style_field("line_width", "线宽 px", "int", min=1, max=6, default=2),
])


def multispark_height(w):
    return _int_in(w, "h", 56, 20, 400)


def multispark_validate(w, errors, warnings):
    metrics = w.get("metrics")
    if not isinstance(metrics, dict) or not isinstance(metrics.get("metrics"), list) \
            or not metrics["metrics"]:
        errors.append("multispark 部件必须有非空的 metrics 组（{metrics: [...]}）")
    else:
        _check_series_items(metrics, errors, allow_range=True)
    samples = w.get("samples")
    if samples is not None and (not isinstance(samples, int) or isinstance(samples, bool)
                                or not 10 <= samples <= 300):
        errors.append("multispark.samples（采样秒数）必须是 10~300 的整数")
    if w.get("mode") not in (None, "overlay", "mirror"):
        errors.append(f"multispark.mode 只支持 overlay / mirror（现在是 {w.get('mode')!r}）")
    _check_range(w, errors)
    _style_check(MULTISPARK_STYLE, w.get("style"), errors, warnings)


# --- disks：磁盘读写速率与温度面板（消费 /hw.json 的 HW.disk 数组） -------------

DISKS_PROPS = [
    {"key": "max_rows", "label": "最多显示盘数", "type": "int", "min": 1, "max": 12, "default": 4},
    {"key": "row_h", "label": "行高 px", "type": "int", "min": 18, "max": 60, "default": 28},
    {"key": "show_temp", "label": "显示温度", "type": "bool", "default": True},
    {"key": "warn_temp", "label": "高温告警阈值 °C", "type": "int", "min": 30, "max": 120, "default": 65},
    {"key": "show_rate", "label": "显示读写速率", "type": "bool", "default": True},
    {"key": "language", "label": "语言", "type": "select", "options": ["auto", "zh", "en"], "default": "auto"},
]

DISKS_STYLE = _build_style([
    ("color", "温度颜色"),
    ("label", "盘名与图标色"),
    ("high", "高温告警色"),
    ("dim", "读写速率色"),
    ("track", "隔行底色"),
], extra=[
    _style_field("zebra", "斑马纹（隔行加深底）", "bool", default=False),
])


def disks_height(w):
    return _int_in(w, "max_rows", 4, 1, 12) * _int_in(w, "row_h", 28, 18, 60)


def disks_validate(w, errors, warnings):
    mr = w.get("max_rows")
    if mr is not None and (not isinstance(mr, int) or isinstance(mr, bool) or not 1 <= mr <= 12):
        errors.append(f"disks.max_rows 必须是 1~12 的整数（现在是 {mr!r}）")
    rh = w.get("row_h")
    if rh is not None and (not isinstance(rh, int) or isinstance(rh, bool) or not 18 <= rh <= 60):
        errors.append(f"disks.row_h 必须是 18~60 的整数（现在是 {rh!r}）")
    wt = w.get("warn_temp")
    if wt is not None and (type(wt) is not int or not 30 <= wt <= 120):
        errors.append(f"disks.warn_temp 必须是 30~120 的整数（现在是 {wt!r}）")
    if w.get("language") not in (None, "auto", "zh", "en"):
        errors.append(f"disks.language 只支持 auto / zh / en（现在是 {w.get('language')!r}）")
    _style_check(DISKS_STYLE, w.get("style"), errors, warnings)


# --- timer：直播计时器 / 倒计时（零传感器依赖） --------------------------------

TIMER_PROPS = [
    {"key": "mode", "label": "模式（已播 / 倒计时）", "type": "select",
     "options": ["uptime", "countdown"], "default": "uptime"},
    {"key": "prefix", "label": "前缀标签（如 LIVE / BRB）", "type": "text", "default": "LIVE"},
    {"key": "minutes", "label": "倒计时分钟", "type": "int", "min": 1, "max": 360, "default": 5},
    {"key": "size", "label": "字号 px", "type": "int", "min": 10, "max": 72, "default": 20},
    {"key": "show_seconds", "label": "显示秒", "type": "bool", "default": True},
]

TIMER_STYLE = _build_style([
    ("color", "时间颜色"),
    ("label", "倒计时前缀色"),
    ("accent", "圆点默认色"),
    ("high", "LIVE / 归零告警色"),
    ("track", "前缀底色"),
], extra=[
    _style_field("dot", "脉冲状态圆点", "bool", default=True),
])


def timer_height(w):
    return _line_h(_int_in(w, "size", 20, 10, 72)) + 6


def timer_validate(w, errors, warnings):
    if w.get("mode") not in (None, "uptime", "countdown"):
        errors.append(f"timer.mode 只支持 uptime / countdown（现在是 {w.get('mode')!r}）")
    mins = w.get("minutes")
    if mins is not None and (not isinstance(mins, int) or isinstance(mins, bool) or not 1 <= mins <= 360):
        errors.append(f"timer.minutes 必须是 1~360 的整数（现在是 {mins!r}）")
    _style_check(TIMER_STYLE, w.get("style"), errors, warnings)


# --- alertbar：系统告警状态条（支持自定义规则 items + 告警视觉模式） ----------
# items[] 每条规则：{metric, op(">="|"<="|"zero"|"nonzero"), value?, level("high"|"warn"), message?}
# 沿用 items + metric 键名，已在 hwobs/refs.py 白名单中，引用遍历零改动。

ALERTBAR_PROPS = [
    {"key": "ok_text", "label": "正常文案", "type": "text", "default": "SYSTEMS NOMINAL"},
    {"key": "effect", "label": "告警样式（发光 / 实心 / 极简）", "type": "select",
     "options": ["glow", "solid", "minimal"], "default": "glow"},
    {"key": "auto_warn", "label": "同时巡检默认阈值与断连", "type": "bool", "default": True},
    {"key": "show_history", "label": "显示历史告警次数与记录", "type": "bool", "default": False},
    {"key": "hide_ok", "label": "正常时自动隐藏（OBS）", "type": "bool", "default": False},
    {"key": "preview_alert", "label": "预览告警样式（仅编辑器）", "type": "bool", "default": False},
    {"key": "size", "label": "字号 px", "type": "int", "min": 10, "max": 32, "default": 14},
    {"key": "language", "label": "语言", "type": "select", "options": ["auto", "zh", "en"], "default": "auto"},
]

ALERTBAR_STYLE = _build_style([
    ("accent", "正常图标色"),
    ("label", "警告黄色"),
    ("high", "危险红色"),
    ("dim", "正常文案色"),
    ("track", "常态底色"),
], extra=[
    _style_field("pulse", "告警脉冲呼吸", "bool", default=True),
    _style_field("radius", "圆角 px", "int", min=0, max=50, default=9),
])


def alertbar_height(w):
    return _line_h(_int_in(w, "size", 14, 10, 32)) + 12


def alertbar_validate(w, errors, warnings):
    if w.get("effect") not in (None, "glow", "solid", "minimal"):
        errors.append(f"alertbar.effect 只支持 glow / solid / minimal（现在是 {w.get('effect')!r}）")
    if w.get("language") not in (None, "auto", "zh", "en"):
        errors.append(f"alertbar.language 只支持 auto / zh / en（现在是 {w.get('language')!r}）")
    items = w.get("items")
    if items is not None:
        if not isinstance(items, list):
            errors.append("alertbar.items 必须是规则数组")
        else:
            ops = {o["id"]: o for o in MAPPING_OPS}
            for n, rule in enumerate(items, 1):
                if not isinstance(rule, dict):
                    errors.append(f"第 {n} 条告警规则必须是对象")
                    continue
                if not isinstance(rule.get("metric"), str) or not rule.get("metric"):
                    errors.append(f"第 {n} 条告警规则缺少 metric")
                op = rule.get("op", ">=")
                if op not in ops:
                    errors.append(f"第 {n} 条告警规则的 op {op!r} 不合法")
                elif ops[op]["needs_value"]:
                    v = rule.get("value")
                    if not isinstance(v, (int, float)) or isinstance(v, bool):
                        errors.append(f"第 {n} 条告警规则（{op}）需要数值阈值")
                if rule.get("level") not in (None, "high", "warn"):
                    errors.append(f"第 {n} 条告警规则的 level 只支持 high / warn")
    _style_check(ALERTBAR_STYLE, w.get("style"), errors, warnings)


# geom 能力声明：编辑器几何面板与画布手柄的单一来源（消灭前端按 type 散落硬编码）。
# - resize: "box"（八向改 w/h）| "square"（横+角等比改 size）| "x"（仅横向）| "none"（无手柄）
# - stretch: True = 未写 w 时可拉通画布右缘
# - show_w / show_h: True = 属性面板几何栏常显「宽」/「高」
def _geom(resize="x", *, stretch=False, show_w=False, show_h=False):
    return {"resize": resize, "stretch": stretch, "show_w": show_w, "show_h": show_h}


CLOCK_PROPS = [
    LANGUAGE_PROP,
    {"key": "size", "label": "字号 px", "type": "int", "min": 10, "max": 120, "default": 32},
    {"key": "seconds", "label": "显示秒", "type": "bool", "default": True},
    {"key": "date", "label": "显示日期", "type": "bool", "default": True},
    {"key": "hour12", "label": "12 小时制", "type": "bool", "default": False},
    ALIGN_PROP,
]
SEGMENT_PROPS = [
    {"key": "metric", "label": "指标", "type": "metric"},
    {"key": "count", "label": "分段数", "type": "int", "min": 3, "max": 64, "default": 20},
    {"key": "gap", "label": "间隙 px", "type": "int", "min": 0, "max": 16, "default": 3},
] + RANGE_PROPS
TREND_PROPS = SERIES_PROPS + [
    {"key": "label", "label": "标题", "type": "text"},
    {"key": "size", "label": "数字字号", "type": "int", "min": 12, "max": 64, "default": 25},
] + RANGE_PROPS
RANGE_PROPS_W = [LANGUAGE_PROP] + SERIES_PROPS + [
    {"key": "scope", "label": "统计范围", "type": "select", "options": ["window", "session"], "default": "window"},
    {"key": "size", "label": "数字字号", "type": "int", "min": 10, "max": 48, "default": 18},
]


def _validate_fields(w, errors, warnings):
    spec = WIDGETS[w["type"]]
    for field in spec["props_schema"]:
        key = field["key"]
        value = w.get(key)
        kind = field["type"]
        if kind == "metric":
            _metric(w, errors, w["type"])
        elif key not in w:
            continue
        elif kind == "int" and (type(value) is not int or not field["min"] <= value <= field["max"]):
            errors.append(f"{field['label']} 需要 {field['min']}~{field['max']} 的整数")
        elif kind == "select" and value not in field["options"]:
            errors.append(f"{field['label']} 选项无效")
        elif kind == "bool" and type(value) is not bool:
            errors.append(f"{field['label']} 需要布尔值")
        elif kind == "text" and not isinstance(value, str):
            errors.append(f"{field['label']} 需要文本")
    _style_check(spec["style_schema"], w.get("style"), errors, warnings)


SCALE_PROPS = [
    {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
    {"key": "ceiling", "label": "量程上限（0 自动，按显示单位）", "type": "int", "min": 0, "max": 1000000, "default": 0},
    {"key": "pivot", "label": "渐变中点 %", "type": "int", "min": 5, "max": 95, "default": 60},
]
SPECTRUM_STYLE = _build_style([
    ("accent", "低载颜色"),
    ("high", "重载告警色"),
], extra=_gradient_fields(True, "启用渐变色带（关 = 纯色）"))
CONSOLE_SIZE = {"key": "size", "label": "字号 px", "type": "int", "min": 8, "max": 64, "default": 15}


def _validate_channels(w, errors, warnings):
    _validate_fields(w, errors, warnings)
    low, high = (3, 8) if w["type"] == "radar" else (2, 6)
    channels = w.get("metrics")
    if not isinstance(channels, list) or not low <= len(channels) <= high:
        errors.append(f"需要 {low}~{high} 个指标")
        return
    for item in channels:
        if not isinstance(item, dict) or not isinstance(item.get("metric"), str) or not item["metric"]:
            errors.append("每路都需要选择指标")
            continue
        if not isinstance(item.get("label", ""), str):
            errors.append("指标简称必须为文本")
        if "color" in item and not is_color(item["color"]):
            errors.append("通道颜色无效")
        mn = item.get("min", 0)
        if type(mn) is not int or not -1000 <= mn <= 1000000:
            errors.append("通道量程下限需要 -1000~1000000 的整数")
        cap = item.get("ceiling", 0)
        if type(cap) is not int or not 0 <= cap <= 1000000:
            errors.append("通道量程上限需要 0~1000000 的整数")


WIDGETS = {
    "liquid": {
        "label": "液位球", "icon": "liquid", "category": "studio",
        "summary": "双层波浪与实时水位",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 180, "h": 180, "amplitude": 5, "speed": 3, "min": 0, "ceiling": 0, "readout": True},
        "style_schema": _build_style([
            ("color", "读数颜色"),
            ("accent", "液位颜色"),
            ("high", "告警色"),
            ("dim", "标题颜色"),
            ("track", "外环底轨"),
        ]),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "amplitude", "label": "浪高 %", "type": "int", "min": 0, "max": 18, "default": 5},
            {"key": "speed", "label": "波速", "type": "int", "min": 0, "max": 10, "default": 3},
            {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
            {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 0},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 180, 1, 8192),
        "validate": _validate_fields,
    },
    "needle": {
        "label": "指针仪表", "icon": "needle", "category": "studio",
        "summary": "弧形刻度与机械指针",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 220, "h": 178, "ticks": 10, "redline": 80, "min": 0, "ceiling": 0, "readout": True},
        "style_schema": _build_style([
            ("color", "读数与主刻度"),
            ("accent", "进度弧与指针"),
            ("high", "警戒区与告警"),
            ("dim", "标题与次刻度"),
            ("track", "底轨颜色"),
        ], extra=_gradient_fields(False, "按负载渐变着色")),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "ticks", "label": "主刻度", "type": "int", "min": 4, "max": 20, "default": 10},
            {"key": "redline", "label": "警戒区 %", "type": "int", "min": 5, "max": 100, "default": 80},
            {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
            {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 0},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 178, 1, 8192),
        "validate": _validate_fields,
    },
    "radar": {
        "label": "雷达图", "icon": "radar", "category": "studio",
        "summary": "3 至 8 路指标的相对负载",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 260, "h": 230, "levels": 4, "readout": True},
        "style_schema": _build_style([
            ("color", "读数颜色"),
            ("accent", "多边形主色"),
            ("high", "告警色"),
            ("dim", "中心标题色"),
            ("track", "网格线色"),
        ]),
        "props_schema": [
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "levels", "label": "网格层数", "type": "int", "min": 2, "max": 8, "default": 4},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 230, 1, 8192),
        "validate": _validate_channels,
    },
    "cores": {
        "label": "核心矩阵", "icon": "cores", "category": "studio",
        "summary": "Windows 逻辑处理器实时占用率，支持卡片网格与紧凑终端行",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 384, "h": 180, "layout": "cards", "columns": 0, "offset": 0, "limit": 64},
        "style_schema": _build_style([
            ("color", "百分比颜色"),
            ("accent", "轻载颜色"),
            ("secondary", "中载颜色"),
            ("high", "重载告警色"),
            ("dim", "核心名与无数据色"),
            ("track", "进度底槽色"),
        ], extra=[
            _style_field("radius", "卡片圆角 px", "int", min=0, max=24, default=8),
            _style_field("show_index", "显示核心编号", "bool", default=True),
            _style_field("show_bar", "显示进度条 / 微波形", "bool", default=True),
        ] + _gradient_fields(True, "轻载→重载平滑渐变")),
        "props_schema": [
            {"key": "layout", "label": "排版风格", "type": "select", "options": ["cards", "btop"], "default": "cards"},
            {"key": "columns", "label": "列数（0 自适应）", "type": "int", "min": 0, "max": 32, "default": 0},
            {"key": "offset", "label": "起始编号", "type": "int", "min": 0, "max": 1023, "default": 0},
            {"key": "limit", "label": "最多显示", "type": "int", "min": 1, "max": 256, "default": 64},
        ],
        "height": lambda w: _int_in(w, "h", 180, 1, 8192),
        "validate": _validate_fields,
    },
    "spectrum": {
        "label": "峰值频谱", "icon": "spectrum", "category": "studio",
        "summary": "历史负载与峰值保持，渐落尾标",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 320, "h": 100, "samples": 36, "decay": 9, "hold": 2, "min": 0, "ceiling": 0},
        "style_schema": _build_style([
            ("color", "峰值顶线色"),
            ("accent", "低载颜色"),
            ("secondary", "中载颜色"),
            ("high", "重载告警色"),
            ("track", "底槽颜色"),
        ], extra=[
            _style_field("radius", "柱顶圆角 px", "int", min=0, max=20, default=3),
        ] + _gradient_fields(False, "启用纵向渐变")),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "samples", "label": "采样秒数", "type": "int", "min": 10, "max": 120, "default": 36},
            {"key": "decay", "label": "每秒回落 %", "type": "int", "min": 1, "max": 50, "default": 9},
            {"key": "hold", "label": "峰值保持秒数", "type": "int", "min": 0, "max": 10, "default": 2},
            {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
            {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 0},
        ],
        "height": lambda w: _int_in(w, "h", 100, 1, 8192),
        "validate": _validate_fields,
    },
    "orbit": {
        "label": "环形历史", "icon": "orbit", "category": "studio",
        "summary": "从十二点顺时针显示历史样本",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 192, "h": 192, "samples": 90, "depth": 28, "min": 0, "ceiling": 0, "readout": True},
        "style_schema": _build_style([
            ("color", "读数颜色"),
            ("accent", "低载射线色"),
            ("secondary", "中载射线色"),
            ("high", "高载告警色"),
            ("dim", "标题颜色"),
            ("track", "底槽射线色"),
        ], extra=_gradient_fields(False, "射线按负载渐变着色")),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "samples", "label": "采样秒数", "type": "int", "min": 10, "max": 300, "default": 90},
            {"key": "depth", "label": "波段宽度 %", "type": "int", "min": 8, "max": 45, "default": 28},
            {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
            {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 0},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 192, 1, 8192),
        "validate": _validate_fields,
    },
    "rings": {
        "label": "同心环", "icon": "rings", "category": "studio",
        "summary": "2 至 6 路指标与独立环形进度",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 210, "h": 210, "gap": 22, "readout": True},
        "style_schema": _build_style([
            ("accent", "默认首环色"),
            ("high", "告警色"),
            ("dim", "标题颜色"),
            ("track", "底轨颜色"),
        ]),
        "props_schema": [
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "gap", "label": "环间距 %", "type": "int", "min": 0, "max": 50, "default": 22},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 210, 1, 8192),
        "validate": _validate_channels,
    },
    "seven": {
        "label": "七段数码管", "icon": "seven", "category": "studio",
        "summary": "复古 LED 数字显示，可调整位数和小数",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 206, "h": 78, "digits": 3, "decimals": 0},
        "style_schema": _build_style([
            ("accent", "亮段颜色"),
            ("high", "告警亮段色"),
            ("secondary", "单位颜色"),
            ("track", "暗段颜色"),
        ]),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "digits", "label": "整数位数", "type": "int", "min": 1, "max": 8, "default": 3},
            {"key": "decimals", "label": "小数位数", "type": "int", "min": 0, "max": 3, "default": 0},
        ],
        "height": lambda w: _int_in(w, "h", 78, 1, 8192),
        "validate": _validate_fields,
    },
    "ticker": {
        "label": "滚动信息栏", "icon": "ticker", "category": "studio",
        "summary": "连续滚动的文字、时间与传感器读数",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 500, "h": 46, "text": "NOW MONITOR    /    {time}", "speed": 52, "size": 18},
        "style_schema": _build_style([
            ("color", "读数高亮色"),
            ("dim", "正文颜色"),
        ]),
        "props_schema": [
            {"key": "text", "type": "text", "label": "滚动正文"},
            {"key": "speed", "label": "速度 px/s", "type": "int", "min": 5, "max": 260, "default": 52},
            {"key": "size", "label": "字号 px", "type": "int", "min": 8, "max": 96, "default": 18},
        ],
        "height": lambda w: _int_in(w, "h", 46, 1, 8192),
        "validate": _validate_fields,
    },
    "fan": {
        "label": "动态风扇", "icon": "fan", "category": "studio",
        "summary": "按转速比例旋转，零转速停转",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 158, "h": 158, "blades": 7, "speed": 2, "min": 0, "ceiling": 3000, "readout": True},
        "style_schema": _build_style([
            ("color", "读数颜色"),
            ("accent", "扇叶与外环色"),
            ("high", "告警色"),
            ("dim", "标题颜色"),
            ("track", "底轨颜色"),
        ]),
        "props_schema": [
            SERIES_PROPS[0],
            {"key": "caption", "type": "text", "label": "标题"},
            {"key": "blades", "label": "扇叶数量", "type": "int", "min": 3, "max": 14, "default": 7},
            {"key": "speed", "label": "满载每秒圈数", "type": "int", "min": 1, "max": 6, "default": 2},
            {"key": "min", "label": "量程下限（0 默认）", "type": "int", "min": -1000, "max": 1000000, "default": 0},
            {"key": "ceiling", "label": "量程上限（0 自动）", "type": "int", "min": 0, "max": 1000000, "default": 3000},
            {"key": "readout", "type": "bool", "label": "显示读数", "default": True},
        ],
        "height": lambda w: _int_in(w, "h", 158, 1, 8192),
        "validate": _validate_fields,
    },
    "matrix": {
        "label": "点阵波形", "icon": "matrix", "category": "chart",
        "summary": "终端风格历史波形，支持盲文点阵、方格、竖条和热力图",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 360, "h": 96, "samples": 60, "pitch": 5, "mode": "mirror", "shape": "dots", "min": 0, "ceiling": 0, "pivot": 60},
        "style_schema": SPECTRUM_STYLE + [
            _style_field("radius", "格圆角 px", "int", min=0, max=16, default=0),
        ],
        "props_schema": SERIES_PROPS[:1] + [dict(SERIES_PROPS[1], default=60),
            {"key": "mode", "label": "方向", "type": "select", "options": ["mirror", "rise", "fall", "heat"], "default": "mirror"},
            {"key": "shape", "label": "像素形状", "type": "select", "options": ["braille", "dots", "blocks", "bars"], "default": "dots"},
            {"key": "pitch", "label": "像素间距 px", "type": "int", "min": 2, "max": 24, "default": 5},
        ] + SCALE_PROPS,
        "height": lambda w: _int_in(w, "h", 96, 1, 8192), "validate": _validate_fields,
    },
    "meter": {
        "label": "渐变标尺", "icon": "meter", "category": "chart",
        "summary": "带名称和读数的连续或分段仪表，支持点状底槽与多色渐变",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 320, "h": 26, "size": 15, "count": 1, "thickness": 9, "track_style": "solid", "min": 0, "ceiling": 0, "pivot": 60},
        "style_schema": _build_style([
            ("color", "读数颜色"),
            ("label", "简称颜色"),
            ("accent", "低载颜色"),
            ("high", "重载告警色"),
            ("track", "轨道底色"),
        ], extra=[
            _style_field("radius", "条圆角 px", "int", min=0, max=50, default=5),
        ] + _gradient_fields(True, "启用渐变色带（关 = 纯色）")),
        "props_schema": SERIES_PROPS[:1] + [
            {"key": "label", "label": "左侧简称（留空隐藏）", "type": "text"},
            CONSOLE_SIZE,
            {"key": "count", "label": "分段数（1 连续）", "type": "int", "min": 1, "max": 100, "default": 1},
            {"key": "thickness", "label": "条宽 px", "type": "int", "min": 1, "max": 100, "default": 9},
            {"key": "track_style", "label": "底轨样式", "type": "select", "options": ["solid", "dots"], "default": "solid"},
        ] + SCALE_PROPS,
        "height": lambda w: _int_in(w, "h", 26, 1, 8192), "validate": _validate_fields,
    },
    "frame": {
        "label": "终端边框", "icon": "frame", "category": "layout",
        "summary": "透明细线框，嵌入编号、标题与右侧注释",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 400, "h": 160, "title": "SYSTEM", "index": "01", "size": 15, "radius": 5, "stroke": 1},
        "style_schema": _build_style([
            ("color", "标题颜色"),
            ("label", "编号与注释色"),
            ("dim", "边框线色"),
        ]),
        "props_schema": [
            {"key": "index", "label": "编号", "type": "text"},
            {"key": "title", "label": "标题", "type": "text"},
            {"key": "tag", "label": "右侧注释", "type": "text"},
            CONSOLE_SIZE,
            {"key": "radius", "label": "边框圆角 px", "type": "int", "min": 0, "max": 60, "default": 5},
            {"key": "stroke", "label": "线宽 px", "type": "int", "min": 1, "max": 8, "default": 1},
        ],
        "height": lambda w: _int_in(w, "h", 160, 1, 8192), "validate": _validate_fields,
    },
    "clock": {
        "label": "数字时钟", "icon": "clock", "category": "data",
        "summary": "本地时间、日期，支持秒和 12 小时制",
        "geom": _geom("x", show_w=True),
        "defaults": {"w": 216, "size": 32, "seconds": True, "date": True, "hour12": False, "align": "left"},
        "style_schema": _build_style([
            ("color", "时间颜色"),
            ("dim", "日期颜色"),
        ]),
        "props_schema": CLOCK_PROPS,
        "height": lambda w: _line_h(_int_in(w, "size", 32, 10, 120)) + (22 if w.get("date", True) else 0),
        "validate": _validate_fields,
    },
    "segments": {
        "label": "分段仪表", "icon": "blocks-meter", "category": "chart",
        "summary": "按指标量程逐格点亮，支持自定义量程与渐变",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 240, "h": 18, "count": 20, "gap": 3, "min": 0, "ceiling": 0},
        "style_schema": _build_style([
            ("accent", "点亮颜色"),
            ("high", "告警色"),
            ("track", "暗格颜色"),
        ], extra=[
            _style_field("radius", "格圆角 px", "int", min=0, max=50, default=4),
        ] + _gradient_fields(False, "启用渐变填充")),
        "props_schema": SEGMENT_PROPS,
        "height": lambda w: _int_in(w, "h", 18, 1, 8192),
        "validate": _validate_fields,
    },
    "trend": {
        "label": "趋势卡片", "icon": "trend", "category": "chart",
        "summary": "单个指标的标题、实时数值和滚动曲线",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 260, "h": 118, "samples": 30, "size": 25, "min": 0, "ceiling": 0},
        "style_schema": _build_style([
            ("color", "数值颜色"),
            ("accent", "曲线颜色"),
            ("high", "告警色"),
            ("dim", "标题颜色"),
        ], extra=[
            _style_field("smooth", "平滑曲线（关 = 硬折线）", "bool", default=True),
            _style_field("auto_scale", "自动缩放 Y 轴（关 = 固定量程）", "bool", default=False),
            _style_field("fill", "填充曲线下面积", "bool", default=True),
            _style_field("gradient", "面积柔和渐变（关 = 纯色透明）", "bool", default=True),
            _style_field("grid", "参考虚线", "bool", default=False),
            _style_field("line_width", "线宽 px", "int", min=1, max=6, default=2),
            _style_field("show_peak", "右上角窗口峰值", "bool", default=False),
        ]),
        "props_schema": TREND_PROPS,
        "height": lambda w: _int_in(w, "h", 118, 1, 8192),
        "validate": _validate_fields,
    },
    "range": {
        "label": "区间统计", "icon": "range", "category": "data",
        "summary": "最近窗口或本次运行期间的最低/平均/最高极值，自动忽略缺失读数",
        "geom": _geom("x", show_w=True),
        "defaults": {"w": 300, "samples": 30, "scope": "window", "size": 18},
        "style_schema": _build_style([
            ("color", "数值颜色"),
            ("high", "告警色"),
            ("dim", "标题颜色"),
        ]),
        "props_schema": RANGE_PROPS_W,
        "height": lambda w: _line_h(_int_in(w, "size", 18, 10, 48)) + 22,
        "validate": _validate_fields,
    },
    "cards": {
        "label": "指标卡片", "icon": "layout-grid",
        "summary": "现代指标卡片网格：图标标题 + 大数字 + 细进度条 + 平滑曲线 + 次要行",
        "category": "data",
        "geom": _geom("x", stretch=True),
        "defaults": {"cols": 4, "gap": 14, "item_height": 84},
        "style_schema": CARD_STYLE,
        "props_schema": CARDS_PROPS,
        "height": cards_height,
        "validate": cards_validate,
    },
    "chips": {
        "label": "指标胶囊行", "icon": "rows-3",
        "summary": "现代胶囊/柔卡/极简指标行，带状态微圆点、自动换行与告警高亮",
        "category": "data",
        "geom": _geom("x", stretch=True),
        "defaults": {"font": 13, "margin_top": 0, "fit": "shrink", "variant": "pill", "wrap": True},
        "style_schema": CHIPS_STYLE,
        "props_schema": CHIPS_PROPS,
        "height": chips_height,
        "validate": chips_validate,
    },
    "text": {
        "label": "自定义文字", "icon": "type",
        "summary": "自定义文本行，正文用 {cpu.usage} 这类占位符插入指标值",
        "category": "data",
        "geom": _geom("x", stretch=True),
        "defaults": {"size": 19, "margin_top": 0, "align": "left"},
        "style_schema": TEXT_STYLE,
        "props_schema": TEXT_PROPS,
        "height": text_height,
        "validate": text_validate,
    },
    "stat": {
        "label": "大数字", "icon": "hash",
        "summary": "自由画布：单指标大数字，支持本次运行峰值徽章与告警高亮",
        "category": "data",
        "geom": _geom("x", show_w=True),
        "defaults": {"size": 26, "show_peak": False, "align": "left"},
        "style_schema": STAT_STYLE,
        "props_schema": STAT_PROPS,
        "height": stat_height,
        "validate": stat_validate,
    },
    "progress": {
        "label": "进度条", "icon": "equal",
        "summary": "自由画布：单指标进度条（可自定义量程、圆角与渐变，可横可竖）",
        "category": "chart",
        "geom": _geom("box", show_w=True),
        "defaults": {"w": 260, "height": 10, "orientation": "h", "min": 0, "ceiling": 0},
        "style_schema": PROGRESS_STYLE,
        "props_schema": PROGRESS_PROPS,
        "height": progress_height,
        "validate": progress_validate,
    },
    "gauge": {
        "label": "圆环仪表", "icon": "circle-dashed",
        "summary": "环形仪表：单指标圆环，可自定义量程、环宽与指针",
        "category": "chart",
        "geom": _geom("square"),
        "defaults": {"size": 120, "ring": 10, "arc": "full", "min": 0, "ceiling": 0},
        "style_schema": GAUGE_STYLE,
        "props_schema": GAUGE_PROPS,
        "height": gauge_height,
        "validate": gauge_validate,
    },
    "html": {
        "label": "自定义 HTML", "icon": "code",
        "summary": "自由画布：自定义 HTML 片段，带 <script> 的动态片段走 HWOB API",
        "category": "advanced",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 300, "h": 60},
        "style_schema": COMMON_STYLE,
        "height": html_height,
        "validate": html_validate,
    },
    "spark": {
        "label": "迷你曲线", "icon": "activity",
        "summary": "自由画布：单指标迷你曲线（可自定义 Y 轴上下限、线宽与平滑度）",
        "category": "chart",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 120, "h": 32, "samples": 30, "min": 0, "ceiling": 0},
        "style_schema": SPARK_STYLE,
        "props_schema": SPARK_PROPS,
        "height": spark_height,
        "validate": spark_validate,
    },
    "bars": {
        "label": "柱状条", "icon": "chart-bar",
        "summary": "自由画布：单指标柱状直方图（可自定义 Y 轴上下限、圆角与渐变）",
        "category": "chart",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 120, "h": 32, "samples": 30, "min": 0, "ceiling": 0},
        "style_schema": BARS_STYLE,
        "props_schema": SPARK_PROPS,
        "height": bars_height,
        "validate": bars_validate,
    },
    "stackbar": {
        "label": "堆叠条", "icon": "align-justify",
        "summary": "自由画布：一组指标按值占比横排分段，每段可自定义颜色",
        "category": "chart",
        "geom": _geom("x"),
        "defaults": {"w": 260, "height": 12},
        "style_schema": STACKBAR_STYLE,
        "height": stackbar_height,
        "validate": stackbar_validate,
    },
    "value": {
        "label": "数值组", "icon": "sigma",
        "summary": "自由画布：一组数值（可带名字/分隔符）—— 卡片数字行与 chips 的原子形态",
        "category": "data",
        "geom": _geom("x"),
        "defaults": {"size": 19, "align": "left"},
        "style_schema": VALUE_STYLE,
        "props_schema": VALUE_PROPS,
        "height": value_height,
        "validate": value_validate,
    },
    "panel": {
        "label": "背景面板", "icon": "square",
        "summary": "自由画布：纯底色矩形，垫在其他部件后面，自己拼卡片",
        "category": "layout",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 200, "h": 100, "finish": "plain"},
        "style_schema": PANEL_STYLE,
        "props_schema": [{"key": "finish", "type": "select", "label": "面板材质",
                          "options": ["plain", "surface", "halo", "grid", "glass", "stripe"], "default": "plain"}],
        "height": panel_height,
        "validate": panel_validate,
    },
    "icon": {
        "label": "图标", "icon": "star",
        "summary": "内置线性图标（cpu/温度/电量/网速…），颜色随外观图标色",
        "category": "layout",
        "geom": _geom("none"),
        "defaults": {"name": "cpu", "size": 24},
        "style_schema": ICON_STYLE,
        "props_schema": ICON_PROPS,
        "height": icon_height,
        "validate": icon_validate,
    },
    "image": {
        "label": "图片", "icon": "image",
        "summary": "URL 图片，cover / contain / fill 适应，圆角描边走外观",
        "category": "layout",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 200, "h": 150},
        "style_schema": IMAGE_STYLE,
        "props_schema": IMAGE_PROPS,
        "height": image_height,
        "validate": image_validate,
    },
    "divider": {
        "label": "分隔线", "icon": "minus",
        "summary": "横 / 竖分隔线，粗细、颜色与端点圆角可调",
        "category": "layout",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 200, "thickness": 2},
        "style_schema": DIVIDER_STYLE,
        "props_schema": DIVIDER_PROPS,
        "height": divider_height,
        "validate": divider_validate,
    },
    "badge": {
        "label": "徽章", "icon": "tag",
        "summary": "药丸底文字，支持 {路径} 插值（底色/描边走外观底色）",
        "category": "data",
        "geom": _geom("x"),
        "defaults": {"size": 15, "text": "{time}"},
        "style_schema": BADGE_STYLE,
        "props_schema": BADGE_PROPS,
        "height": badge_height,
        "validate": badge_validate,
    },
    "light": {
        "label": "状态灯", "icon": "lightbulb",
        "summary": "状态灯：单指标正常/告警/缺数据三色圆点，可带名字",
        "category": "data",
        "geom": _geom("x"),
        "defaults": {"size": 12},
        "style_schema": LIGHT_STYLE,
        "props_schema": LIGHT_PROPS,
        "height": light_height,
        "validate": light_validate,
    },
    "dynicon": {
        "label": "动态图标", "icon": "toggle-right",
        "summary": "动态图标：按数值切图标（映射行自上而下首个命中生效），可配兜底与缺数据图标",
        "category": "data",
        "geom": _geom("x"),
        "defaults": {"size": 24, "default_icon": "pulse"},
        "style_schema": DYNICON_STYLE,
        "props_schema": DYNICON_PROPS,
        "height": dynicon_height,
        "validate": dynicon_validate,
    },
    "table": {
        "label": "表格", "icon": "table",
        "summary": "表格：行=指标（名字/数值/条/状态灯/条件图标五种列任选并排序），列跨行对齐",
        "category": "data",
        "geom": _geom("x", stretch=True),
        "defaults": {"cols": ["label", "value", "bar"], "head": True, "row_h": 26},
        "style_schema": TABLE_STYLE,
        "props_schema": TABLE_PROPS,
        "height": table_height,
        "validate": table_validate,
    },
    "multispark": {
        "label": "对比曲线", "icon": "trending-up",
        "summary": "多指标叠层对比曲线 / 上下双向镜像波形，支持独立配色与独立量程",
        "category": "chart",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {"w": 260, "h": 56, "samples": 45, "mode": "overlay", "min": 0, "ceiling": 0},
        "style_schema": MULTISPARK_STYLE,
        "props_schema": MULTISPARK_PROPS,
        "height": multispark_height,
        "validate": multispark_validate,
    },
    "disks": {
        "label": "磁盘列表", "icon": "hard-drive",
        "summary": "自动列出所有已导出硬盘：型号 + 温度 + 实时读写 MB/s，可自定义高温阈值",
        "category": "data",
        "geom": _geom("x", stretch=True, show_w=True),
        "defaults": {"w": 360, "row_h": 28, "max_rows": 4, "show_temp": True, "warn_temp": 65, "show_rate": True, "language": "auto"},
        "style_schema": DISKS_STYLE,
        "props_schema": DISKS_PROPS,
        "height": disks_height,
        "validate": disks_validate,
    },
    "timer": {
        "label": "直播计时器", "icon": "timer",
        "summary": "LIVE 已播时长 / BRB 倒计时，自带脉冲圆点指示（零传感器依赖）",
        "category": "data",
        "geom": _geom("x"),
        "defaults": {"mode": "uptime", "prefix": "LIVE", "minutes": 5, "size": 20, "show_seconds": True},
        "style_schema": TIMER_STYLE,
        "props_schema": TIMER_PROPS,
        "height": timer_height,
        "validate": timer_validate,
    },
    "alertbar": {
        "label": "告警状态条", "icon": "shield-alert",
        "summary": "自定义阈值告警规则 + 自动巡检，支持发光/实心/极简三种告警样式",
        "category": "data",
        "geom": _geom("x", stretch=True, show_w=True),
        "defaults": {
            "w": 320, "size": 14, "ok_text": "SYSTEMS NOMINAL",
            "effect": "glow", "auto_warn": True, "show_history": False, "hide_ok": False,
            "preview_alert": False, "language": "auto",
        },
        "style_schema": ALERTBAR_STYLE,
        "props_schema": ALERTBAR_PROPS,
        "height": alertbar_height,
        "validate": alertbar_validate,
    },
    "curve": {
        "label": "矢量曲线", "icon": "spline",
        "summary": "自由矢量贝塞尔曲线 / 折线 / 引导线，支持 PS 钢笔绘制与切线手柄编辑",
        "category": "layout",
        "geom": _geom("box", show_w=True, show_h=True),
        "defaults": {
            "w": 220, "h": 90, "smooth": True, "closed": False,
            "thickness": 2, "dash": "solid", "arrow_start": "none", "arrow_end": "none",
        },
        "style_schema": _build_style([
            ("accent", "曲线颜色"),
        ], extra=[
            _style_field("fill", "填充内部区域", "bool", default=False),
            _style_field("fill_alpha", "填充不透明度 %", "range", min=5, max=100, step=5, default=16),
        ]),
        "props_schema": [
            {"key": "smooth", "label": "平滑曲线（关 = 折线）", "type": "bool", "default": True},
            {"key": "closed", "label": "闭合路径", "type": "bool", "default": False},
            {"key": "thickness", "label": "线宽 px", "type": "int", "min": 1, "max": 24, "default": 2},
            {"key": "dash", "label": "线型（实线 / 虚线 / 点线）", "type": "select",
             "options": ["solid", "dashed", "dotted"], "default": "solid"},
            {"key": "arrow_start", "label": "起点端点", "type": "select",
             "options": ["none", "arrow", "dot", "diamond"], "default": "none"},
            {"key": "arrow_end", "label": "终点端点", "type": "select",
             "options": ["none", "arrow", "dot", "diamond"], "default": "none"},
        ],
        "height": lambda w: _int_in(w, "h", 90, 20, 4000),
        "validate": lambda w, e, warn: _curve_validate(w, e, warn),
    },
}


def _valid_pair(val, lo=-3.0, hi=3.0):
    return (isinstance(val, list) and len(val) == 2
            and all(isinstance(v, (int, float)) and not isinstance(v, bool)
                    and lo <= v <= hi for v in val))


def _curve_validate(w, errors, warnings):
    _validate_fields(w, errors, warnings)
    pts = w.get("points")
    if pts is not None:
        if not isinstance(pts, list) or not 2 <= len(pts) <= 64:
            errors.append("curve.points 需要包含 2~64 个锚点")
        else:
            for p in pts:
                if _valid_pair(p, -2.0, 3.0):
                    continue
                if isinstance(p, dict):
                    x, y = p.get("x"), p.get("y")
                    ok_xy = (isinstance(x, (int, float)) and not isinstance(x, bool)
                             and isinstance(y, (int, float)) and not isinstance(y, bool)
                             and -2.0 <= x <= 3.0 and -2.0 <= y <= 3.0)
                    ok_in = ("in" not in p or p["in"] is None or _valid_pair(p["in"], -4.0, 4.0))
                    ok_out = ("out" not in p or p["out"] is None or _valid_pair(p["out"], -4.0, 4.0))
                    ok_mode = (p.get("mode") in (None, "smooth", "corner"))
                    if ok_xy and ok_in and ok_out and ok_mode:
                        continue
                errors.append("curve.points 每个锚点需要是 [x, y] 或 {x, y, in?, out?, mode?} 归一化贝塞尔锚点")
                break


# 「添加部件」菜单：节顺序与节名在 CATEGORIES（SSOT），归节看各登记的 category；
# MENU_ORDER 只决定同一节内谁先谁后（组内排序），登记顺序本身不承载语义。
MENU_ORDER = [
    "liquid", "needle", "radar", "cores", "spectrum", "orbit", "rings", "seven", "ticker", "fan",
    "stat", "value", "cards", "chips", "table", "disks", "clock", "timer", "range", "alertbar", "badge", "light", "dynicon", "text",
    "matrix", "meter", "frame", "trend", "progress", "segments", "gauge", "spark", "multispark", "bars", "stackbar",
    "panel", "curve", "divider", "icon", "image",
    "html",
]

CATEGORIES = [
    ("studio", "动态仪表"),
    ("data", "数据"), ("chart", "图表"), ("layout", "布局"),
    ("advanced", "高级"),
]


def get(wtype):
    return WIDGETS.get(wtype)


def refs_of(widget):
    """单个部件引用的输出路径。"""
    return refs.iter_refs(widget)
