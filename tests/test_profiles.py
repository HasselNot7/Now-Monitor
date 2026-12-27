"""多版式档位：存档位/列表/切换/删除 + 名字安全 + modified 检测。

临时目录顶掉 profiles 的存储路径，并把 config 的 OVERLAY_FILE 指到临时副本，
绝不碰仓库里用户真实的 overlays/monitor.json。
"""

import json
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from hwobs import config, profiles    # noqa: E402

tmp = Path(tempfile.mkdtemp())
# 当前已发布版式：一个合法的最小 v2 配置
base = {"version": 2, "canvas": {"w": 1920, "h": 200, "padding": [12, 24]}, "widgets": []}
overlay = tmp / "monitor.json"
overlay.write_text(json.dumps(base, ensure_ascii=False), encoding="utf-8")

# 重定向：档位目录 + config 的默认落盘路径（profiles 显式传 config.OVERLAY_FILE）
profiles.PROFILES_DIR = tmp / "overlays" / "profiles"
profiles.ACTIVE_FILE = profiles.PROFILES_DIR / ".active"
config.OVERLAY_FILE = overlay

assert profiles.list_all() == {"profiles": [], "active": None}

# 存档位：快照当前版式 + 设为生效
entry, err = profiles.save("全屏档")
assert entry and not err and entry["active"], (entry, err)
assert (profiles.PROFILES_DIR / "全屏档.json").is_file()
assert profiles._read_active() == "全屏档"

# 非法名：路径穿越 / 空 / 含分隔符一律拒
for bad in ["a/b", "..", "", "  ", "x\\y", "带*号"]:
    assert profiles.save(bad)[0] is None, bad
assert profiles.save("x" * 60)[0] is None    # 超长

# 改当前版式后再存第二档
base2 = {**base, "canvas": {"w": 800, "h": 300, "padding": [12, 24]}}
overlay.write_text(json.dumps(base2), encoding="utf-8")
profiles.save("角落档")
lst = profiles.list_all()
assert {p["name"] for p in lst["profiles"]} == {"全屏档", "角落档"}
assert lst["active"] == "角落档"    # 存档位会把自己设为生效

# 切回全屏档：monitor.json 被写成全屏档的内容（800→1920）
ok, err = profiles.activate("全屏档")
assert ok and not err
assert config.read(config.OVERLAY_FILE)["canvas"]["w"] == 1920
assert profiles._read_active() == "全屏档"

# modified 检测：生效档内容 != 当前版式时标 modified
overlay.write_text(json.dumps({**base, "canvas": {"w": 1000, "h": 200, "padding": [12, 24]}}), encoding="utf-8")
lst = profiles.list_all()
full = next(p for p in lst["profiles"] if p["name"] == "全屏档")
assert full["active"] and full["modified"], full

# 切换不存在的档 / 删不存在的档
assert profiles.activate("没有这档")[0] is None
assert profiles.remove("没有这档")[0] is False

# 删除生效档：文件没了 + active 标记清空
assert profiles.remove("全屏档")[0] is True
assert not (profiles.PROFILES_DIR / "全屏档.json").exists()
assert profiles._read_active() is None
assert len(profiles.list_all()["profiles"]) == 1

shutil.rmtree(tmp, ignore_errors=True)
print("test_profiles OK")
