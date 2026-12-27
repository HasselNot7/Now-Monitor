"""从管理页 SVG 导出多尺寸 Windows 图标和透明背景 PNG。

仅重新生成图标时需要安装渲染工具。
    python -m pip install resvg-py
    python scripts/make_icon.py
"""

import struct
from pathlib import Path

from resvg_py import svg_to_bytes

ROOT = Path(__file__).resolve().parent.parent
SVG = ROOT / "frontend/public/favicon.svg"
ASSETS = ROOT / "assets"
SIZES = (16, 20, 24, 32, 40, 48, 64, 128, 256)


def render(size):
    return svg_to_bytes(svg_path=str(SVG), width=size, height=size)


def main():
    ASSETS.mkdir(exist_ok=True)
    # ICO 支持直接嵌入 PNG。各档分别从矢量原稿渲染，256 在目录中编码为 0。
    entries = bytearray(struct.pack("<HHH", 0, 1, len(SIZES)))
    payload = bytearray()
    start = 6 + 16 * len(SIZES)
    for size in SIZES:
        png = render(size)
        dimension = size % 256
        entries.extend(struct.pack("<BBBBHHII", dimension, dimension, 0, 0,
                                   1, 32, len(png), start + len(payload)))
        payload.extend(png)

    (ASSETS / "app.ico").write_bytes(entries + payload)
    (ASSETS / "app_preview.png").write_bytes(render(256))
    (ASSETS / "now-monitor.png").write_bytes(render(1024))


if __name__ == "__main__":
    main()
