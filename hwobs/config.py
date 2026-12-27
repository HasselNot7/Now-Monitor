"""版式配置的读写。

规矩：
- 读入即迁移：v1（rows）读到内存就变成 v2（widgets），上层只见 v2；落盘一律 v2。
- 写之前先过校验，有 error 就不落盘（用户手滑填个 cols=0 不该让叠加层黑掉）。
- 覆盖前备份成 .bak，并提供回滚。
- 用 os.replace 原子替换：半份 JSON 会让 OBS 浏览器源直接白屏。
- 写完回读确认能解析、且就是我们发过去的那份。
"""

import json

from . import layout, paths, registry, storage
from .aida import controller

OVERLAY_FILE = paths.overlay_path("monitor")

SCHEMA_VERSION = 2


def migrate(cfg):
    """v1 -> v2：rows 改名 widgets，补上版本号。v2 原样返回，非 dict 原样返回。"""
    if not isinstance(cfg, dict) or cfg.get("version") == SCHEMA_VERSION:
        return cfg
    out = dict(cfg)
    out["version"] = SCHEMA_VERSION
    if "rows" in out:
        out["widgets"] = out.pop("rows")
    return out


def read(path=None):
    path = path or OVERLAY_FILE
    return migrate(json.loads(path.read_text(encoding="utf-8")))


def _backup(path):
    bak = path.with_suffix(path.suffix + ".bak")
    if path.is_file():
        storage.atomic_write(bak, path.read_bytes())
        return bak
    return None


def validate(cfg, path=None):
    """不写盘的预检：版式校验 + 导出预算。结构不合法时只报错误，不往下走。"""
    path = path or OVERLAY_FILE
    cfg = migrate(cfg)
    problem = _sane(cfg)
    if problem:
        return {"errors": [problem], "warnings": [], "est_height": 0,
                "canvas_w": None, "canvas_h": None, "referenced": [],
                "needed_ids": [], "ok": False, "target": str(path)}
    try:
        ids, plan = controller.propose(cfg)
        rep = layout.check(cfg, plan=plan)
        if rep.get("unknown"):
            # 只有补齐默认指标即可通过整份校验时，才允许编辑器自动注册。
            rep["can_seed"] = layout.check(cfg, reg=registry.with_builtin(), plan=plan)["ok"]
    except (TypeError, AttributeError, KeyError, IndexError, ValueError, OverflowError):
        return {"ok": False, "errors": ["部件字段的类型或取值不合法，请检查导入的版式"], "warnings": [],
                "referenced": [], "needed_ids": [], "widgets": len(cfg["widgets"]),
                "canvas_w": cfg["canvas"]["w"], "canvas_h": cfg["canvas"]["h"], "est_height": 0}
    rep["needed_ids"] = ids
    rep["budget"] = {k: plan[k] for k in ("count", "usable", "worst_bytes",
                                          "typical_bytes", "fits", "truncated_at")}
    if not cfg.get("widgets"):
        rep["warnings"] = rep.get("warnings", []) + \
            ["版式是空的：去「版式编辑」加部件"]
    rep["target"] = str(path)
    return rep


def _sane(cfg):
    """结构底线。校验器假设这些存在，缺了会抛异常而不是给出好读的报错。"""
    if not isinstance(cfg, dict):
        return "配置必须是 JSON 对象"
    if not isinstance(cfg.get("widgets"), list):
        return "widgets 必须是数组（可以是空的，去编辑器加部件或加载默认样式）"
    if cfg.get("prompt") is not None and not isinstance(cfg["prompt"], dict):
        return "prompt 必须是对象"
    for index, widget in enumerate(cfg["widgets"], 1):
        if not isinstance(widget, dict) or not isinstance(widget.get("type"), str):
            return f"第 {index} 个部件必须是带 type 的对象"
    canvas = cfg.get("canvas")
    if not isinstance(canvas, dict):
        return "缺少 canvas 对象"
    for k in ("w", "h"):
        v = canvas.get(k)
        if not isinstance(v, int) or v < 50:
            return f"canvas.{k} 必须是不小于 50 的整数（现在是 {v!r}）"
    return None


@storage.serialized
def save(cfg, path=None):
    """校验通过才写。返回 (是否写入, 校验报告)。入参可以是 v1，落盘一律 v2。"""
    path = path or OVERLAY_FILE
    cfg = migrate(cfg)
    rep = validate(cfg, path)
    if rep["errors"]:
        return False, rep                    # 有错误就不落盘

    text = json.dumps(cfg, ensure_ascii=False, indent=2) + "\n"
    # 语义比对：内容没变就不动文件。但若磁盘上还是 v1（或排版不同），
    # 借这次保存把文件升级成 v2 规范形式 —— "落盘一律 v2" 才成立。
    if path.is_file():
        try:
            raw = path.read_text(encoding="utf-8")
            if migrate(json.loads(raw)) == cfg and raw == text:
                rep["unchanged"] = True
                return True, rep
        except ValueError:
            pass                               # 现存文件已损坏，照常覆盖修复

    bak = _backup(path)
    storage.atomic_write(path, text)

    back = read(path)
    if back != cfg:
        if bak:
            storage.atomic_write(path, bak.read_bytes())
        rep["errors"] = rep["errors"] + ["回读与写入内容不一致，已恢复备份"]
        return False, rep

    rep["backup"] = str(bak) if bak else None
    return True, rep


@storage.serialized
def rollback(path=None):
    """从 .bak 恢复。返回 (是否恢复, 恢复后的校验报告)。"""
    path = path or OVERLAY_FILE
    bak = path.with_suffix(path.suffix + ".bak")
    if not bak.is_file():
        return False, None
    try:
        cfg = read(bak)
    except (ValueError, RecursionError):
        return False, {"errors": ["备份文件已损坏，当前版式未改动"]}
    rep = validate(cfg, path)
    if not rep["ok"]:
        return False, rep
    rep["restored_from"] = str(bak)
    rep["overwrote"] = path.is_file()
    # 先验证再替换，上一份发布版式保留为新的备份，允许撤销回滚。
    backup_data = bak.read_bytes()
    _backup(path)
    try:
        storage.write_json(path, cfg)
    except OSError:
        storage.atomic_write(bak, backup_data)
        raise
    return True, rep
