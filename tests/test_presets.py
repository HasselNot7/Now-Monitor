"""用户模板库：存/列/删 + 内置坏文件容错。临时目录顶掉模块级路径常量。"""

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from hwobs import presets    # noqa: E402

tmp = Path(tempfile.mkdtemp())
presets.BUILTIN_FILE = tmp / "builtin.json"
presets.USER_FILE = tmp / "user_presets.json"
presets.BUILTIN_FILE.write_text(
    json.dumps({"presets": [
        {"id": "a", "name": "A", "desc": "d", "config": {}},
        "垃圾条目",   # 非 dict，应被跳过而不是炸整个端点
    ]}), encoding="utf-8")

lst = presets.list_all()
assert len(lst) == 1 and lst[0]["source"] == "builtin", lst

cfg = {"version": 2, "canvas": {"w": 600, "h": 100, "padding": [12, 24]}, "widgets": []}
entry, err = presets.add({"name": "T", "desc": "x", "config": cfg})
assert entry and not err and entry["id"].startswith("u-"), (entry, err)

# 非法输入：没名字 / 没 config / 版式校验不过 / spec 根本不是 dict
assert presets.add({"name": "  ", "config": cfg})[1] == "模板要有名字"
assert presets.add({"name": "T"})[1] == "缺少 config（版式本体）"
bad, why = presets.add({"name": "坏", "config": {"version": 2, "canvas": {"w": 10, "h": 10}, "widgets": []}})
assert bad is None and "校验" in why, why
assert presets.add("不是字典")[1] == "模板要有名字"

lst = presets.list_all()
assert [p["source"] for p in lst] == ["builtin", "user"], lst
assert lst[1]["name"] == "T" and lst[1]["config"]["canvas"]["w"] == 600

# 落盘可读回；删除只认用户模板
assert json.loads(presets.USER_FILE.read_text(encoding="utf-8"))["presets"][0]["id"] == entry["id"]
assert not presets.remove("a")                      # 内置不可删
assert presets.remove(entry["id"])
assert not presets.remove(entry["id"])              # 再删一次 -> False
assert len(presets.list_all()) == 1

# 用户文件被手改坏也不能挡住列表和再保存
presets.USER_FILE.write_text("{这不是json", encoding="utf-8")
assert len(presets.list_all()) == 1
entry2, err2 = presets.add({"name": "T2", "desc": "", "config": cfg})
assert entry2 and not err2
assert len(presets.list_all()) == 2

print("test_presets OK")
