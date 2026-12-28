"""安全的自定义指标算术公式求值器（纯 AST 白名单，零 eval 风险）。

支持：
- 指标占位符：{cpu.power_w}、{gpu.temp}（也支持通过指标 id 引用）
- 算术运算：+  -  *  /  %  **  及一元 +/-、括号
- 内置函数：min(...)、max(...)、abs(x)、round(x)、clamp(x, lo, hi)
- 缺数或除零安全返回 None，绝不抛异常影响采样循环。
"""

import ast
import math
import operator
import re

REF_RX = re.compile(r"\{([A-Za-z0-9_.]+)\}")
MAX_EXPR_LEN = 240
MAX_AST_NODES = 80

_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}

_UNARY_OPS = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}


def _safe_clamp(x, lo, hi):
    return max(lo, min(hi, x))


_FUNCS = {
    "min": min,
    "max": max,
    "abs": abs,
    "round": round,
    "clamp": _safe_clamp,
}


def extract_refs(expr: str) -> list[str]:
    """按出现顺序去重提取公式中的 {指标路径} 列表。"""
    if not isinstance(expr, str):
        return []
    return list(dict.fromkeys(REF_RX.findall(expr)))


def _prepare(expr: str):
    """将 {cpu.power_w} 替换为安全占位变量名 __m0, __m1...，返回 (替换后表达式, {变量名: 原始引用})。"""
    mapping = {}
    rev = {}

    def _sub(m):
        ref = m.group(1)
        if ref not in rev:
            var = f"__m{len(rev)}"
            rev[ref] = var
            mapping[var] = ref
        return rev[ref]

    return REF_RX.sub(_sub, expr), mapping


def _check_node(node, allowed_vars: set[str]):
    if isinstance(node, ast.Expression):
        _check_node(node.body, allowed_vars)
    elif isinstance(node, ast.Constant):
        if not isinstance(node.value, (int, float)) or isinstance(node.value, bool):
            raise ValueError("公式里只允许数字常量")
    elif isinstance(node, ast.Name):
        if node.id not in allowed_vars:
            raise ValueError(f"未知标识符：{node.id}（引用指标请用 {{路径}} 包裹）")
    elif isinstance(node, ast.BinOp):
        if type(node.op) not in _BIN_OPS:
            raise ValueError("不支持的运算符")
        _check_node(node.left, allowed_vars)
        _check_node(node.right, allowed_vars)
    elif isinstance(node, ast.UnaryOp):
        if type(node.op) not in _UNARY_OPS:
            raise ValueError("不支持的一元运算符")
        _check_node(node.operand, allowed_vars)
    elif isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in _FUNCS:
            raise ValueError("仅支持函数：min / max / abs / round / clamp")
        if node.keywords:
            raise ValueError("函数不支持关键字参数")
        if not node.args:
            raise ValueError(f"函数 {node.func.id} 缺少参数")
        if node.func.id == "clamp" and len(node.args) != 3:
            raise ValueError("clamp 需要 3 个参数：clamp(值, 最小值, 最大值)")
        if node.func.id in ("abs", "round") and len(node.args) != 1:
            raise ValueError(f"{node.func.id} 仅接受 1 个参数")
        for arg in node.args:
            _check_node(arg, allowed_vars)
    else:
        raise ValueError("公式包含不允许的语法")


def validate_formula(expr: str, known_refs: set[str] | None = None):
    """校验公式语法与引用合法性。返回 (refs, None) 或 (None, 错误说明)。"""
    if not isinstance(expr, str) or not expr.strip():
        return None, "公式不能为空"
    text = expr.strip()
    if len(text) > MAX_EXPR_LEN:
        return None, f"公式过长（最多 {MAX_EXPR_LEN} 个字符）"
    refs = extract_refs(text)
    if not refs:
        return None, "公式里请至少引用一个指标，例如 {cpu.power_w} + {gpu.power_w}"
    if known_refs is not None:
        missing = [r for r in refs if r not in known_refs]
        if missing:
            return None, f"未找到引用的指标：{', '.join(missing)}"
    prepared, mapping = _prepare(text)
    try:
        tree = ast.parse(prepared, mode="eval")
    except SyntaxError:
        return None, "公式语法错误，请检查括号与运算符"
    if sum(1 for _ in ast.walk(tree)) > MAX_AST_NODES:
        return None, "公式过于复杂"
    try:
        _check_node(tree, set(mapping.keys()))
    except ValueError as e:
        return None, str(e)
    return refs, None


def _eval_node(node, env: dict[str, float]):
    if isinstance(node, ast.Expression):
        return _eval_node(node.body, env)
    if isinstance(node, ast.Constant):
        return float(node.value)
    if isinstance(node, ast.Name):
        return env[node.id]
    if isinstance(node, ast.UnaryOp):
        return _UNARY_OPS[type(node.op)](_eval_node(node.operand, env))
    if isinstance(node, ast.BinOp):
        left = _eval_node(node.left, env)
        right = _eval_node(node.right, env)
        if isinstance(node.op, (ast.Div, ast.Mod)) and right == 0:
            raise ZeroDivisionError()
        if isinstance(node.op, ast.Pow) and (abs(right) > 12 or abs(left) > 1e6):
            raise OverflowError()
        return _BIN_OPS[type(node.op)](left, right)
    if isinstance(node, ast.Call):
        fn = _FUNCS[node.func.id]
        args = [_eval_node(a, env) for a in node.args]
        return float(fn(*args))
    raise ValueError("unsupported")


def evaluate(expr: str, values: dict[str, float | None]):
    """按 values 字典求值；任一引用缺值、除零或结果非有限数时返回 None。"""
    if not isinstance(expr, str) or not expr.strip():
        return None
    prepared, mapping = _prepare(expr.strip())
    env = {}
    for var, ref in mapping.items():
        v = values.get(ref)
        if v is None or not isinstance(v, (int, float)) or not math.isfinite(v):
            return None
        env[var] = float(v)
    try:
        tree = ast.parse(prepared, mode="eval")
        _check_node(tree, set(mapping.keys()))
        res = _eval_node(tree, env)
    except Exception:      # noqa: BLE001
        return None
    return res if isinstance(res, (int, float)) and math.isfinite(res) else None
