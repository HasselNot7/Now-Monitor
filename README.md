<p align="center">
  <img src="images/hero-v06.svg" width="100%" alt="Now Monitor · OBS Studio 实时硬件监控叠加层">
</p>

<h3 align="center">为 OBS 直播设计的实时硬件监控叠加层</h3>
<p align="center">Studio 0.6.0 · 41 种部件 · 53 套模板 · 多源采集 · 运算指标 · 条件动画</p>

<p align="center">
  <a href="https://github.com/HasselNot7/Now-Monitor/releases/download/v0.6.0/Now-Monitor-0.6.0-win64.zip"><img src="images/download-v06.svg" height="42" alt="下载 Windows x64 整合包 v0.6.0"></a>
  &nbsp;
  <a href="https://github.com/HasselNot7/Now-Monitor/releases/tag/v0.6.0"><img src="images/release-v06.svg" height="42" alt="查看 v0.6.0 更新说明"></a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> · <a href="#模板画廊">模板画廊</a> · <a href="#版式编辑器">版式编辑器</a> · <a href="#开发与参考">开发与参考</a>
</p>

![终端全景 · 盲文点阵波形、核心矩阵、磁盘与实时网络带宽](images/showcase-panoramic.png)

## 快速开始

准备好 Windows 10 或 11（64 位）与 OBS Studio。内置 NVML（NVIDIA 显卡直读）与 Windows 系统计数器开箱即用，搭配 [AIDA64](https://www.aida64.com/) 或 HWiNFO64 共享内存可补齐更多传感器。整合包已包含运行环境。

1. **启动程序**　[下载整合包](https://github.com/HasselNot7/Now-Monitor/releases/download/v0.6.0/Now-Monitor-0.6.0-win64.zip)并完整解压，运行 `Now-Monitor.exe`。管理页会自动打开，直播时请保持程序运行。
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

### 先在独立工作区试用

在 v0.6.0 解压目录打开 PowerShell，运行 `.\Now-Monitor.exe --studio-preview`。试用工作区默认使用 8875 端口，第一次打开会载入「潮汐控制台」。版式和指标单独保存在 `%LOCALAPPDATA%\Now-Monitor-Preview`，可与正式工作区同时运行。想把设计带回正式工作区时，在模板库导出 JSON，再用相同或更新版本导入。

## 模板画廊

![终端紧凑底栏 · 三联微线框、点阵双波与渐变标尺](images/showcase-hud.png)

![转播控制台 · 直播计时、四路实时曲线与底部滚动播报](images/showcase-broadcast.png)

![温度观测站 · 60 秒温度热力块、风扇转速与双芯功耗](images/showcase-thermal-v2.png)

喜欢浅色桌面或桌搭风格？试试「薄荷工作台」—— 柔和留白的 Bento 卡片搭配三环负载与双向网速曲线，也可随时一键切换任意配色主题。

<p align="center">
  <img src="images/showcase-mint.png" width="76%" alt="薄荷工作台 · 浅色 Bento 卡片、系统负载同心环与双向网速曲线">
</p>

| 直播场景 | 模板 | 画布尺寸 |
| :--- | :--- | :--- |
| 终端全景 | 终端全景 · 终端紧凑底栏 | `1200 × 544` · `1080 × 154` |
| 直播转播 | 转播控制台 · 赛事实况条 | `924 × 262` · `1280 × 138` |
| 温度功耗 | 温度观测站 · 温控面板 | `856 × 380` · `628 × 190` |
| 浅色桌搭 | 薄荷工作台 · 日光侧屏 | `760 × 354` · `320 × 412` |
| 局部叠加 | 透明角标 · 极简游戏顶条 | `590 × 74` · `1240 × 52` |

可按场景、形状和透明背景筛选 53 套内置模板，按部件或尺寸搜索，放大查看动态示例，试用不同配色，也能把自己的版式存为模板，或导入、导出 JSON 文件。载入模板会按需补齐默认指标，只修改草稿，支持撤销。

<details>
<summary><strong>浏览 Studio 模板库</strong></summary>

![Studio 模板库 · 场景筛选与主题试色](images/ui-library-v06.png)

缩略图使用示例数据，图片和 HTML 显示为占位符。

</details>

## 版式编辑器

在左侧部件库挑选 **41 种部件**，拖到画布上定位，右侧调整数据、配色渐变、中英文排版与条件规则。按 `P` 预览，满意后再发布。

![版式编辑器 · 模拟预览、图层分组与折叠式外观面板](images/ui-editor-v06.png)

## 多源采集与运算指标

支持 `AIDA64 → HWiNFO64 → NVML → Windows` 四级数据源自动融合回退，可在「指标总表」随时调整优先级与开关状态；在「自定义指标」可通过公式自由组合已有指标，并自定义 `custom.<路径>` 名称。

![指标总表 · 四级多数据源优先级与实时来源追踪](images/sources-panel.png)

![自定义指标 · 公式运算构建器与自定义路径管理](images/custom-metrics.png)

### 试一条高温告警

1. 在模板库搜索「温度」，打开「云上温度计」。双击进入分组，再选中 CPU 温度数字。
2. 在右侧「条件」里调整阈值和颜色。可选变色、呼吸、发光、警告标记、隐藏、仅满足时显示。阈值按显示单位比较，多条规则同时满足时最后一条优先。
3. 点工具栏「模拟」，切换待机、游戏、满载或高温，也可选择任意指标，输入极端值或模拟缺失。底部状态栏会提示可能溢出的读数。
4. 点击「返回实时数据」。模拟值只留在编辑器预览中，保存、发布和导出都只包含版式与规则。

### 复用自己的样式

- 点击画布空白处，在「全局样式」选择字体、背景圆角、过渡时间和帧率。可选 15、25、30、60 FPS 或低功耗静态模式。内置仪表按此限制动画，传感器仍约每秒采样一次。自定义 HTML 的脚本自行控制动画。
- 配色主题可以转成自定义色板。点击「保存样式」把当前颜色、字体、圆角和动画偏好保存在本机浏览器，之后可应用到其他版式。使用自定义字体时，请在运行 OBS 的机器上安装该字体。
- 内置模板默认使用纯色底板。在「背景面板 → 属性 → 面板材质」可以手动开启柔光、玻璃或网格。
- 在「文字」中选中标签、数值或单位，再用「应用到」指定某一列或某一项。可以独立调整字体、字号、字重、字距、字形和颜色。「重置此处」恢复继承。自定义 HTML 内部的文字由组件自己的 CSS 控制。
- 选中部件，在「外观」里单独换字体、复制或粘贴兼容样式。拖动 X、Y、W、H 字段名可调整位置和大小，按住 Shift 加速。选中三个以上可移动对象，可按水平或垂直方向等距排列。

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
- 点击左上角「版式编辑器」菜单可切换已发布档位、拆解经典部件、还原上一版或放弃草稿。管理界面内置 Inter 和 Noto Sans SC，叠加层可独立选择字体。

</details>

<details>
<summary><strong>查看 41 种部件与版式字段</strong></summary>

| type | 说明 |
|:---:|:---|
| `liquid` / `needle` / `fan` | 液位球、指针仪表、转速驱动的风扇。转速缺失时显示占位符 |
| `radar` / `rings` | 雷达图 3–8 路，同心环 2–6 路。每路可设置简称、量程、颜色 |
| `cores` | Windows 逻辑处理器占用率，支持起始编号、数量和列数。第一帧等待差分样本 |
| `spectrum` / `orbit` | 历史读数的峰值频谱与环形历史 |
| `seven` / `ticker` | 七段数码管、可插入指标的连续滚动信息栏 |
| `matrix` / `meter` / `frame` | 终端点阵波形、渐变标尺和嵌入标题的边框 |
| `multispark` / `disks` / `timer` / `alertbar` | 对比曲线、磁盘列表、计时器和告警状态条 |
| `curve` | 自由贝塞尔曲线绘制部件，支持控制点手柄与渐变描边 |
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

![自定义 HTML 动态圆环](images/ui-html-v06.png)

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
