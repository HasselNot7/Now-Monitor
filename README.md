<p align="center">
  <img src="images/now-monitor.svg" width="100%" alt="Now Monitor · OBS Studio × AIDA64 硬件监控叠加层">
</p>

<h3 align="center">为 OBS 直播设计的实时硬件监控叠加层</h3>
<p align="center">23 种部件 · 8 套模板 · 本地编辑 · 实时预览</p>

<p align="center">
  <a href="https://github.com/HasselNot7/Now-Monitor/releases/download/v0.4.4/Now-Monitor-0.4.4-win64.zip"><img src="images/download.svg" height="42" alt="下载 Windows x64 整合包 v0.4.4"></a>
  &nbsp;
  <a href="https://github.com/HasselNot7/Now-Monitor/releases/tag/v0.4.4"><img src="images/release.svg" height="42" alt="查看 v0.4.4 更新说明"></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> · <a href="#模板画廊">模板画廊</a> · <a href="#版式编辑器">版式编辑器</a> · <a href="#开发与参考">开发与参考</a>
</p>

![极光横幅 · 时钟与 CPU、GPU、RAM 实时趋势](images/horizon.png)

## 快速开始

准备好 Windows 10 或 11（64 位）、OBS Studio 和支持共享内存的 [AIDA64](https://www.aida64.com/)。整合包已包含运行环境。

1. **启动程序**　[下载整合包](https://github.com/HasselNot7/Now-Monitor/releases/download/v0.4.4/Now-Monitor-0.4.4-win64.zip)并完整解压，运行 `Now-Monitor.exe`。管理页会自动打开，直播时请保持程序运行。
2. **连接传感器**　在 AIDA64 → Sensor Data 开启 Shared Memory，勾选传感器。在「开始使用」检查连接和内存预算。
3. **设计版式**　打开「版式编辑 → 模板库」，选择一套模板。预览满意后点击「保存并发布」。
4. **接入 OBS**　发布后从总览复制地址。在 OBS 新建「浏览器」源，取消「本地文件」，粘贴地址并填写画布宽高。

> 默认叠加层地址为 `http://127.0.0.1:8765/`，管理页为 `http://127.0.0.1:8765/admin/`。端口被占用时以实际地址为准。更改画布尺寸后，请同步修改 OBS 浏览器源的宽高。

<details>
<summary><strong>查看 AIDA64 共享内存设置截图</strong></summary>

缺少读数时，在「指标总表」筛选无数据的项目，或到「自定义指标」注册本机传感器。

![AIDA64 共享内存设置](images/aida64.png)

</details>

<details>
<summary><strong>从旧版本升级与恢复草稿</strong></summary>

退出旧版服务，从[所有版本](https://github.com/HasselNot7/Now-Monitor/releases)下载新版，解压到单独目录再启动。整合包继续使用 `%LOCALAPPDATA%\Now-Monitor` 下的配置，源码运行则读取项目目录。切换运行方式前，可在模板库中导出当前版式。

如果 OBS 仍显示旧版画面，请先刷新一次浏览器源。之后发布、切换档位或回滚时，叠加页会自动更新。未发布的草稿保存在原浏览器的同一服务地址下。另一窗口先发布时，旧草稿会被拦截，可先导出草稿再重新载入。

</details>

## 模板画廊

游戏画面只留了一个角落？试试「透明角标」。想让观众看到温度波动？「温控面板」会把当前温度、分段仪表和最近一分钟的统计放在一起。

<p align="center">
  <img src="images/thermal-en.png" width="76%" alt="温控面板的英文版，显示 CPU 和 GPU 当前温度及最低、平均、最高值">
</p>

| 直播场景 | 模板 | 画布尺寸 |
| :--- | :--- | :--- |
| 横屏底栏 | 实况底栏 · 极光横幅 | `1120 × 132` · `1160 × 148` |
| 竖屏侧栏 | 紧凑侧栏 · 日光侧屏 | `312 × 348` · `320 × 412` |
| 局部叠加 | 透明角标 · 三环仪表 | `590 × 74` · `480 × 180` |
| 温度与带宽 | 温控面板 · 双向网速 | `628 × 190` · `380 × 242` |

可按名称或尺寸搜索 8 套内置模板，也能把自己的版式存为模板，或导入、导出 JSON 文件。载入模板会按需补齐默认指标，只修改草稿，支持撤销。

<details>
<summary><strong>展开查看全部 8 套模板</strong></summary>

![模板库中的 8 套内置版式](images/templates.png)

缩略图使用示例数据，图片和 HTML 显示为占位符。

</details>

## 版式编辑器

在左侧部件库挑选 **23 种部件**，拖到画布上定位，右侧调整数据和外观。按 `P` 预览，满意后再发布。

![版式编辑器 · 搜索温度指标并插入正文](images/metric-picker.png)

### 搜索一下，插入实时读数

在自定义文字、徽章或 HTML 正文里输入 `{`，或点「插入指标」。搜索「温度」，选择「CPU 温度」，编辑器就会填入 `{cpu.temp}`。选中已有内容再插入即可替换。

| 输入 | 显示示例 |
| :--- | :--- |
| `CPU {cpu.usage}` | CPU 36% |
| `显卡 {gpu.temp}` | 显卡 63 °C |
| `{date} · {time}` | 2026-12-27 · 20:30:15 |

**中英文标签**　点击画布空白处，在「画布属性 → 标签语言」选择中文或 English。区间统计、表头和时钟的星期会一起切换。单个部件也可以指定语言，手写标题、指标名称和管理页语言保持原样。

<details>
<summary><strong>快捷键、图层与界面强调色</strong></summary>

管理界面的默认强调色为经典蓝（`#3884FF`）。在侧栏点击「界面强调色」，或点击编辑器右上角的调色板，可选择预设、打开取色器或输入六位 HEX 色值。颜色会在同一浏览器的同一服务地址下保存，随时可以恢复默认蓝色。此设置不写入版式。

- 超宽画布上方提供全景导航，可拖动取景框定位。含自定义 HTML 的版式用轮廓表示，避免重复运行脚本。按 Shift + 1 看完整画布，Shift + 2 聚焦选区，Shift + 0 回到原尺寸。
- 按 V 选择，按 H 平移，也可以按住空格拖动。Ctrl + 滚轮围绕指针缩放。F 隐藏两侧面板，P 预览未发布的草稿，Esc 退出预览。
- 在「图层」搜索名称或指标，双击名称改名，拖动调整顺序。按住 Shift 多选，Ctrl + G 成组。右键打开图层菜单，按 Esc 关闭菜单并保留选区。切到「部件库」可单击添加或拖入画布。
- 右侧可设置画布尺寸、主题和透明背景。选中部件后在「属性」里调整位置、对齐和数据，在「外观」里调整样式。单选时相对画布对齐，多选时相对选区对齐。
- 点击左上角「版式编辑器」菜单可切换已发布档位、拆解经典部件、还原上一版或放弃草稿。管理界面内置 Inter 和 Noto Sans SC，叠加层字体保持不变。

</details>

<details>
<summary><strong>查看 23 种部件与版式字段</strong></summary>

| type | 说明 |
|:---:|:---|
| `cards` | 指标卡片网格：标题 + 进度条 + 大数字 + 小字 + 迷你曲线，逐槽位可换指标 |
| `chips` | 小指标行，一行摆一串传感器 |
| `stat` | 大数字 |
| `clock` | 数字时钟，可切换 12 小时制、秒和日期 |
| `segments` | 分段仪表，可调分段数、间隙和轨道颜色 |
| `trend` | 趋势卡片，组合标题、实时读数和曲线 |
| `range` | 区间统计，显示最近一段采样的最低、平均和最高值 |
| `progress` | 进度条 |
| `gauge` | 圆环仪表，按指标量程定标，超温变红 |
| `text` | 文本行，`{cpu.usage}` 占位符插值，`{time}` `{date}` 本地时钟 |
| `html` | 自定义 HTML + `<script>`，带 `HWOB` 数据 API |
| `spark` / `bars` / `stackbar` | 曲线、柱状图和堆叠条 |
| `value` / `table` | 数值组合与表格 |
| `icon` / `dynicon` / `light` | 固定图标、条件图标和状态灯 |
| `badge` / `image` / `panel` / `divider` | 徽章、图片、背景面板和分隔线 |

</details>

<details>
<summary><strong>自定义 HTML · 动态圆环与 HWOB 示例</strong></summary>

选中 HTML 部件后可试用「动态圆环」和「60 秒曲线」。在脚本中点「插入指标」可插入原始值、带单位的文字或历史序列。下面的示例每秒更新一次读数。

```html
<strong></strong>
<script>
  const label = HWOB.root.querySelector('strong')
  HWOB.onTick(() => {
    label.textContent = HWOB.text('cpu.usage')
  })
</script>
```

`HWOB.get('cpu.usage')` 返回原始值，`HWOB.history('cpu.usage', 60)` 提供最近的采样序列。每个动态部件在独立的同源 iframe 中运行，预览会显示脚本错误。**脚本具有同源访问权限，请只加载可信的代码和模板。**

![自定义 HTML 动态圆环](images/html-ring.png)

</details>

<details>
<summary><strong>状态总览与 Now Playing 搭配示例</strong></summary>

总览显示最近 60 秒的实际样本。移动指针可以对照同一时间的四项读数。服务重启后，历史会重新积累。暂停管理页的自动刷新不影响 OBS。

可将 [Now Playing](https://github.com/Widdit/now-playing-service) 的 Shell 风格浏览器源与 Now Monitor 一起放进 OBS 场景。打开画布的「透明背景」，即可在游戏画面上同时显示硬件读数和正在播放的曲目。

![OBS 场景示例](images/obs.png)

</details>

## 开发与参考

<details>
<summary><strong>从源码运行、测试与打包</strong></summary>

在 Windows 上安装 Python、Node.js 和 npm，在仓库根目录执行以下命令。

```powershell
python -m pip install -r requirements.txt
cd frontend
npm ci
npm run build
cd ..
python -m hwobs --open
```

| 操作 | 命令 |
|:---:|:---|
| 起后端 | `python -m hwobs`（127.0.0.1:8765） |
| 前端开发 | `cd frontend && npm ci && npm run dev`（5173，API 自动代理到 8765） |
| 回归测试 | `python scripts/test.py`（Windows，含 HTTP、并发、回滚与默认值对账） |
| 默认值对账 | `python scripts/check-defaults.py`（widgets.py defaults ↔ JS 兜底 / props_schema，改默认值后跑） |
| 打包 exe | `python -m pip install -r requirements-dev.txt && python scripts/build.py` |

前端构建支持 Node.js 18、20 或 22 及以上版本。

</details>

<details>
<summary><strong>服务架构与数据流</strong></summary>

```
浏览器 ──HTTP──> FastAPI (uvicorn, 127.0.0.1:8765)
                   ├── /api/*        管理页 API
                   ├── /hw.json /overlay.json /metrics.json /sensors
                   ├── /            叠加层 web/monitor.html（零依赖原生页面，OBS 用）
                   └── /admin       管理页（React 19 + HeroUI v2 构建产物，静态文件）
```

监控项：**AIDA64 导出 → 注册表映射成指标 → 版式引用**。
管理页"自定义指标"视图会把未注册的传感器列出来，点"做成指标"填名字单位即可，
存 `metrics.user.json`（用户数据目录），不需要重启。

</details>

<details>
<summary><strong>版式格式、API 与 AIDA64 限制</strong></summary>

### 自定义版式（schema v2）

版式是 JSON（管理页可视化编辑，存 `overlays/monitor.json`，打包后落在
`%LOCALAPPDATA%\Now-Monitor`）：

```jsonc
{
  "version": 2,
  "canvas":  { "w": 2000, "h": 200, "mode": "free", "language": "zh" },
  "prompt":  { "user": "...", "cmd": "...", "cursor": true, "size": 19,
               "x": 24, "y": 12 /* 自由画布下可拖动。不写=落在画布内边距 */ },
  "widgets": [ /* 部件数组 */ ]
}
```

内置部件在 `hwobs/widgets.py` 登记校验与几何、`web/overlay/registry.js` 的 `WIDGET_TYPES`
登记渲染，两边以 type 为契约。几何全部来自配置本身，改字号/内边距校验跟着变。

### API

| 方法+路径 | 用途 |
|:---|:---|
| GET `/api/widgets/meta` | 部件属性、默认值、主题与图标 |
| GET/POST/DELETE `/api/layout/components` | 列出、保存或删除自定义组件 |
| GET `/api/health` | 版本及采样状态 |
| GET `/api/monitor` | 同一份硬件快照与最近 60 个样本，历史仅驻留内存 |
| GET `/api/runtime` | 版式、指标、主题及版本号，编辑器用 `?preview=1` 跳过已发布版式 |
| GET `/hw.json` `/overlay.json` `/metrics.json` `/sensors` | 数据 |
| GET/POST `/api/layout-check` | 校验磁盘配置 / 校验草稿 |
| GET `/api/aida/status` `/api/aida/plan` | 导出清单状态与只读对比（缺哪些/补全清单。**不写 AIDA64 的 ini**） |
| PUT `/api/config`。POST `/api/config/rollback` | 版式写盘（校验不过不落盘、备份、原子替换）/ 回滚 |
| GET `/api/sensors/unknown`。POST/DELETE `/api/metrics/custom` | 自定义指标（删除 = 回未知池） |
| POST `/api/metrics/preset`。GET/POST/DELETE `/api/layout/presets` | 一键注册默认指标集 / 模板库：内置+用户模板列表、存为模板（保存前过一遍完整校验）、删除 |
| GET/POST/DELETE `/api/profiles`。POST `/api/profiles/activate` | 多版式档位：列表 / 把当前发布版式另存为档 / 删除 / 切换生效（走 config.save：校验+备份） |
| POST `/api/app/shutdown` | 退出程序（需 `confirm`，管理页按钮用） |

写入版式或回滚时，可将 `GET /overlay.json` 返回的 `ETag` 原样放入 `If-Match`。版本冲突返回 HTTP 412。旧客户端未传此请求头时仍支持直接保存。版式、模板和组件的 JSON 请求体上限为 1 MiB。

### 注册表模型（0.3.0 起）

`metrics.user.json` 就是注册表的全部。新装机器上它不存在 -> 注册表为空，
所有导出传感器都是"未知传感器"，用户自己挑着注册 —— 各家 AIDA64 版本/主板不同，
硬编码的传感器 ID 在别人机器上大半是死行。内置 `metrics.json` 降级为默认指标集
（预设），一键整包搬进用户文件，幂等。旧版用户文件首次加载自动迁移，无感。

### 三个必须知道的限制

1. **AIDA64 共享内存固定 4096 字节**，约最坏 36 / 典型 47 个传感器，写满**静默截断**。
   选指标本质是分配字节，管理页的预算条就是干这个的。
2. **传感器 ID 因机器而异**（活动网卡可能是 `SNIC4*`，还会重连变号）。
   注册新指标用 `agg` 正则而不是写死 ID。温度读到 0 当"无数据"。
3. **速率类传感器不带单位**。`python -m hwobs.calibrate --long` 与 Windows
   计数器对拍标定。流量不足会明确说"区分不开"。

</details>

## 参与和致谢

欢迎通过 [Issues](https://github.com/HasselNot7/Now-Monitor/issues) 报告问题或提交 PR。反馈显示异常时，请附上版本、画布尺寸和复现步骤，分享版式前请移除个人信息。

感谢 [Now Playing](https://github.com/Widdit/now-playing-service) 项目及其开发者提供设计参考。

## 许可证

项目采用 [MIT 许可证](LICENSE)。随附字体的许可文件见 [frontend/public/fonts](frontend/public/fonts)。
