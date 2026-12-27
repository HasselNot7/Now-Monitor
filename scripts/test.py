"""旧脚本有模块级状态，每个测试文件使用独立 Python 进程。"""

import os
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
env = dict(os.environ, PYTHONUTF8="1")
for path in [*sorted((root / "tests").glob("test_*.py")), root / "scripts/check-defaults.py"]:
    print(path.name, flush=True)
    subprocess.run([sys.executable, str(path)], cwd=root, env=env, check=True)
