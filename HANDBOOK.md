# NextAI 极简划词助手 · 项目手册

> 这是本项目唯一的项目文档，内容包括：
> - 产品目标与已确认的决定
> - 阶段进度
> - 协作约定
> - 技术参考：架构、事件契约、设计规范和本机避坑
>
> 接手的 AI 与开发者先读这份。每轮改动做完后同步更新它。

---

## 0. 当前交付

- **代码**
  - 分支 `custom/minimal-ui`，每轮都推送到 GitHub 公开仓库 [Cosmos-et-Ciel/nextai-translator](https://github.com/Cosmos-et-Ciel/nextai-translator)。这个分支也是该仓库的默认分支。
  - 基于上游 `nextai-translator/nextai-translator` v0.6.81（Tauri v2 + React 18），只改 Windows 桌面端。
- **已部署**：`app\app.exe` 是 `be54fdc`（WebView2 运行时中途更新后不再报错退出）的构建。
- **最近一次真实桌面验收**（`be54fdc`，2026-12-16）
  - 先让 158 占住数据目录再启动程序（系统已装 159）：第一次建窗失败后约 0.3 秒自动重启，随后正常打开，没有弹错误框。
  - 记事本拖选和双击都出光球；点光球弹出浮窗并出译文；点外面收起。
- **还没实测**
  - 全屏不出光球没在游戏里实际验证过。当时只读了游戏窗口的属性来确认原因。
  - 程序运行中途运行时被更新、再新建浮窗：只在隔离的小程序里复现并验证过，正式程序要等系统下次更新才会碰到。

---

## 1. 产品目标与已确认的决定

### 要做成什么

Windows 上的极简划词翻译：
1. 选中文字后，旁边出现一个小光球。
2. 点光球，在文字旁展开一张译文卡片。
3. 点卡片外面或按 `Esc` 收起。

需要更多功能时，卡片可一键展开成完整的 NextAI Translator 主界面，并带上当前的原文和结果。完整界面的顶栏也能切回卡片。

设计原则是**克制与精致并重**：
- 视觉跟 Windows 11 原生控件走。
- 动效有来有回。
- 默认只开必要的功能，其余做成设置。

### 已确认的产品规则

改动下面任何一条前，先和用户确认。

**光球**
- **出现方式**：划词后先出光球，点了才弹浮窗。快捷键取词直接弹浮窗。
- **外观**
  - Windows 11 原生控件风格的 32px 中性圆盘。
  - 图标是 A 在左下、文 在右上，中间两道弧形箭头一来一回。
  - A 用中性墨色，文 用系统强调色，箭头浅灰。悬停时圆盘填满强调色。
- **位置**
  - 默认在选中文字末尾旁边，读不到选区时在鼠标松开处。
  - 会避开别的程序的划词工具栏。
  - 可设为始终跟随鼠标。
- **消失**
  - 固定只有「左键点别处」和「切换前台窗口」两种。
  - 空闲、远离、滚轮、按键、右键/中键各是一个设置项，默认全关。
- **不出光球的场合**（快捷键取词不受这些限制）
  - 全屏和无边框全屏程序：游戏、视频、幻灯片。这是设置项，默认开。
  - 光标被锁在窗口里：窗口化游戏、虚拟机。
  - 黑名单里的程序。
  - 密码框。
  - 读不到选区、又没有系统 I 形光标或文本插入符的地方。

**浮窗**
- **布局**
  - 没有标题栏，译文就是第一行。
  - 所有控件收在底部一行：模式图标、原文、语种、思考时间、操作图标。
- **关闭按钮**默认不显示，点外面就关。设置里可以打开；窗口固定时总会显示。
- **拖动**：卡片上任何空白处都能拖动；按在文字上仍是选字。
- **原文和模型的思考过程**默认收起，点了才展开，窗口不会随思考过程忽长忽短。
- **长文本**：超过 8000 字的原文先请用户确认，再发请求。
- **配色**跟随 Windows 系统强调色；换了强调色不用重启。

**动效**
- 浮窗从光球圆心展开；关闭时从同一个点出发、沿同一方向「吹散」。
- 动画速度默认 1.2×，设置里可选 0.8×、1×、1.2×、1.5×、2×。

**取词与其他行为**
- **取词方式**
  - 默认「智能」：用 UI Automation 读选区，不碰剪贴板。
  - 「兼容」：复制选区，用完把剪贴板原样还原。
- **自动更新**已关闭，免得上游更新把定制版覆盖回原版。
- **启动**：再次双击快捷方式会调出完整窗口；开机自启时保持静默。

---

## 2. 目录、远端与协作约定

### 关键路径（严禁混淆）

| 用途 | 路径 | 说明 |
| :--- | :--- | :--- |
| **源码仓库（总目录）** | `D:\.workspace\@Tools\NextAI-Translator` | 在此修改代码与编译；git 远端 `origin` = 自己的 fork（`Cosmos-et-Ciel/nextai-translator`），`upstream` = 上游 `nextai-translator/nextai-translator`，开发分支 `custom/minimal-ui` |
| **编译产物** | `D:\.workspace\@Tools\NextAI-Translator\src-tauri\target\release\app.exe` | 内嵌 `dist/tauri` 前端资源 |
| **实际运行目录** | `D:\.workspace\@Tools\NextAI-Translator\app\app.exe` | 仓库根下的 `app\`（`.gitignore` 忽略），即原版安装目录搬进来，含 `uninstall.exe` 与 macOS 专用的 `resources\`。桌面/开始菜单快捷方式、开机自启（`HKCU\...\Run` 的 `NextAI Translator`，带 `--silently`）、「已安装的应用」卸载信息（`HKCU\...\Uninstall\NextAI Translator`）、`HKCU\Software\yetone\NextAI Translator` 都指向这里。部署时覆盖此文件。**不要对仓库执行 `git clean -fdx`**，会连 `app\` 一起删掉 |
| **原版备份** | `D:\.workspace\@Tools\NextAI-Translator\app\app.exe.stock.bak` | 上游原版 v0.6.81 备份 |
| **用户配置目录** | `%APPDATA%\xyz.yetone.apps.openai-translator\config.json` | 含用户的 DeepSeek API Key 与设置；**切勿修改 `tauri.conf.json` 中的 `identifier`**，否则配置无法继承 |

### Git 与 GitHub

- **远端**
  - `origin` 是自己的公开 fork `Cosmos-et-Ciel/nextai-translator`。
  - `upstream` 是上游 `nextai-translator/nextai-translator`。
  - 开发分支是 `custom/minimal-ui`。
  - GitHub 账号原名 AwesomeCiel，已改名为 Cosmos-et-Ciel，不要再写旧名。
- **每轮做完都推送到 GitHub**：本地提交后紧接着执行 `git push origin custom/minimal-ui`，让 GitHub 上始终是最新的一份。这是用户在 2026-12-13 定的。
- **提交身份**用仓库本地配置：`eliaschen2001v1` / `112267483+Cosmos-et-Ciel@users.noreply.github.com`。这是公开仓库，不要用个人邮箱提交。
- **提交信息**沿用历史格式：英文，以 `feat:` / `fix:` / `docs:` / `chore:` 开头，正文说清改了什么、为什么。
- **不要执行 `git clean -fdx`**：它会连 `app\` 运行目录一起删掉。

### 必须遵守

- **切勿修改 `src-tauri/tauri.conf.json` 的 `identifier`**，否则用户配置无法继承。
- **不要提交任何用户密钥**；调试日志里打印配置时，对 API Key 脱敏。
- **不要从 AI 的隔离终端拉起桌面 GUI**（原因见避坑清单）。结束用户正在运行的进程前，先征得同意。
- **用 computer use 操控鼠标前先问一声**：用户可能正在玩游戏。
- **语言**：与用户沟通用中文；代码、注释和提交信息用英文。
- **不要修改 `D:\.workspace` 自身的权限。**

---

## 3. 每轮开发与交付流程

每轮改动按下面的顺序做完，缺一步都不算完成：

1. **类型检查**：`pnpm.cmd exec tsc --noEmit`。改动涉及单元测试时，再跑 `pnpm.cmd exec vitest run`；改了 Rust 再跑 `cargo test --release`。其中 `ocr::tests::english_first_engine_list_still_reads_chinese` 在本机一定失败：它需要英文 OCR 语言包，本机只装了中文。
2. **前端构建**：`pnpm.cmd build-tauri-renderer`。
3. **Release 编译**：`cargo build --release`，需要先载入 VS 的 `vcvars64.bat`。
4. **部署**：停掉运行目录里的旧进程，覆盖 `app\app.exe`，给目录和 exe 设 **High** 完整性标签。
5. **更新本手册**
   - 写进新增的架构、事件契约、设置项和踩到的坑。
   - 更新第 0 节「当前交付」和第 8 节「阶段与完成状态」。
6. **在真实桌面验收**（computer use，先征得同意）
   - 至少验：记事本划词出光球、点光球弹出浮窗、点外面收起。
   - 再验本轮改动相关的项。
7. **提交，并推送到 GitHub。**
8. **提醒用户**双击桌面快捷方式启动、验收。

### 编译与部署命令

本机已安装全部编译依赖：`Node.js 26`、`pnpm 9.1.3`、`Rust 1.100 (x86_64-pc-windows-msvc)`、`Visual Studio 2022 Build Tools (VCTools)`、`WebView2 Runtime`。

#### 快速增量编译与部署（PowerShell 5.1）

```powershell
# 1. 类型检查 + 构建前端 (约 10~15 秒)
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;" + $env:PATH
Set-Location "D:\.workspace\@Tools\NextAI-Translator"
& "$env:APPDATA\npm\pnpm.cmd" exec tsc --noEmit
if ($LASTEXITCODE -ne 0) { exit 1 }
& "$env:APPDATA\npm\pnpm.cmd" build-tauri-renderer
if ($LASTEXITCODE -ne 0) { exit 1 }

# 2. 增量编译 Rust Release (仅改前端时约 10~20 秒，改 Rust 时约 15~40 秒)
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
$cargoBin = "$env:USERPROFILE\.cargo\bin"
cmd.exe /c "call `"$vcvars`" && set PATH=$cargoBin;%PATH% && cd /d `"D:\.workspace\@Tools\NextAI-Translator\src-tauri`" && cargo build --release"
if ($LASTEXITCODE -ne 0) { exit 1 }

# 3. 停止旧进程 -> 覆盖部署 -> 强制修复完整性级别
$destDir = "D:\.workspace\@Tools\NextAI-Translator\app"
$destExe = "$destDir\app.exe"
Get-Process | Where-Object { $_.Path -eq $destExe } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600
Copy-Item "D:\.workspace\@Tools\NextAI-Translator\src-tauri\target\release\app.exe" $destExe -Force
icacls $destDir /setintegritylevel "(OI)(CI)H" | Out-Null
icacls $destExe /setintegritylevel "H" | Out-Null
```

> **仅调前端样式时的极速预览**：也可在本地真实桌面终端跑 `pnpm dev-tauri` 享受 Vite HMR 毫秒级热更新，确认满意后再执行上方 Release 构建部署。

---

## 4. 核心改造文件地图

主要自定义改动集中在以下源码文件（`src-tauri/gen/schemas/*.json` 为 Tauri 构建自动同步）：

### 一次划词的完整链路（Phase C 之后）

```
左键手势 ──WH_MOUSE_LL──▶ mouse_hook.rs 钩子回调（只打时间戳、投递通道，绝不做慢活）
                              │
                              ▼  selection-hook-worker 线程
          手势判定：拖选(≥10px 且 ≥120ms) / 双击·三击(系统双击时间与范围)
          资格过滤：非本进程窗口、WM_NCHITTEST=HTCLIENT、非独占全屏/演示、光标没被按下点的窗口关住（ClipCursor）、
                    按下点的窗口不是铺满整块屏幕的全屏/无边框全屏窗口（orbOffInFullscreen，默认开）、
                    文本类光标（多击时同一连击中任一击满足即可）、前台非本进程、按下点所在程序不在 selectionBlockedApps 黑名单
                              │  延迟 40ms(拖选) / ≤220ms(多击，等可能的下一击)
                              ▼
          取词方式 selectionReadMode：
            smart（默认）：selection.rs::probe_selection() 用 UI Automation 读焦点控件的选区，完全不碰剪贴板
                Text(文本) → 出光球；Empty / Protected(密码框) → 不出光球；
                Unknown(控件不支持 TextPattern) → 只有按下/松开时是系统 I 形光标、或焦点控件有文本插入符时
                    才出"惰性光球"（点击时才复制）；否则不出——游戏自绘光标会被当成"文本类光标"，UIA 又读不到游戏，必须靠这一关挡住
            compat：read_selected_text()（快照剪贴板 → Ctrl+C → 读文本 → 原样还原）
                              │
                              ▼
          show_orb()：orbPosition = selection（默认）：用 UI Automation 的选区行矩形（须离松开点 32px 内才可信）
                      放在选中文字末尾右侧，放不下依次试 末尾下方 / 开头上方 / 开头左侧；读不到选区时退回鼠标：
                      正向拖选/双击 松开点右下 (+8, +10 逻辑像素)，反向拖选 左上。orbPosition = cursor 时始终跟随鼠标。
                      orbAvoidToolbars（默认开）：候选位置被别的窗口或程序自带的划词工具栏（UIA 按钮/工具栏/菜单）
                      占住就换下一个；出现后约 250 / 650 / 1250ms 再查三次，工具栏晚到也会把光球挪开（悬停时不挪）。
                      淡出条件（→ thumb-hide）：固定只有 左键点别处 / 切前台窗口；
                      其余规则在设置里单独开启，默认全关：光标久未靠近（orbHideOnIdle + orbIdleSeconds）/
                      光标离"光球 + 选区"太远（orbHideOnLeave + orbLeaveDistance）/ 滚轮 / 按键 / 右键·中键
                              │  光标移上圆盘 → 窗口才变为可点击（其余透明边距点击穿透到下方程序）
                              │  点击光球（钩子按圆形命中区判定；光球窗口 WS_EX_NOACTIVATE，不抢焦点）
                              ▼
          activate_orb：bloom_orb() 发 thumb-open 播放"绽开"，260ms÷动画速度 后才真正隐藏；惰性光球先把焦点还给来源窗口再复制取词
          windows::set_source_editable(..) + open_lookup_with_text(text, LookupAnchor{x, sel_top, sel_bottom, origin: 光球圆心})
              → utils::send_text(text)  先发 change-text（浮窗立刻切骨架）
              → place_inline_lookup_window()  目标显示器 DPI + 骨架高度定位，SetWindowPos 原子落位
              → show + inline-lookup-shown { showSeq, placement(含 originX/originY), inPlace, sourceEditable, motionSpeed }
              → 浮窗卡片从光球圆心"展开"（圆形揭示 + 缩放 + 行级错峰淡入）
```

快捷键取词（`show_translator_window_with_selected_text_command`）与本地 IPC（`launch_ipc_server`）走同一个 `open_compact_lookup_at`。快捷键取词（Phase C）会用 `selection::selection_anchor()` 找选区位置：smart 模式先取 UI Automation 选区的外接矩形（最后一行左端 + 整体上下沿），取不到再用系统插入符 `GetGUIThreadInfo.rcCaret`；落在鼠标所在显示器工作区内、且高度不超过半屏时以它为锚点，否则（以及 IPC）退回鼠标位置 ±14 逻辑像素。键盘选中文字后按快捷键，浮窗因此出现在文字旁而不是鼠标处。快捷键取词用 `selection::read_selection()`：smart 模式下 UI Automation 读不到（Unknown）或说"没有选区"（Empty）时都回退复制，因为用户主动按了快捷键。

### 前端（React 18 + TypeScript + `react-jss`）

1. **[src/common/components/InlineLookup.tsx](src/common/components/InlineLookup.tsx)**（极简浮窗核心 UI）
   - 透明外框（`.frame`, `padding: 12px`）+ 圆角 16px 磨砂玻璃卡片（`.card`），深/浅色双主题自适应。
   - 顶部 2px 流式极光进度条（`.auroraBar`），仅 `isLoading` 时流淌渐变，结束平滑淡出。
   - **没有标题栏，译文就是第一行**：卡片自上而下只有 结果区 →（按需展开的面板）→ 一行 `.dock`。
     - **一行 dock**（无分割线、无底色，和卡片一体）：左侧一组是 模式图标 → 原文按钮 → 语种徽章 `EN → 简中 ▾` → 思考芯片，弹性空白 `.metaSpacer` 之后是操作图标（复制 / 替换 / 停止或重试 / 朗读 / **固定** / 展开 ↗）。服务商名放进重试的 tooltip。
     - **模式收纳成图标**：`ModeIcon` 显示当前模式（翻译 文A / 润色 笔 / 总结 列表 / 解释 灯泡）。点击后 `.modeRail` 从图标向右展开（`railOpen`：`clip-path: inset()` 从 26px 宽展到全宽，260ms `cubic-bezier(0.16, 1, 0.3, 1)`），盖在这一行上，内含带图标的四个模式与弹性滑块 `modeIndicator`。选了别的模式后滑块先滑过去，320ms 后折回（`railClose` 150ms）；点别处或 `Esc` 立即折回。状态 `railState: 'closed' | 'open' | 'closing'`。`Alt+1~4` 不用展开也能切换。
     - **自适应**：`ResizeObserver` 量 dock 宽度——小于 `COMPACT_DOCK_WIDTH`（420）时思考芯片只显示「✦ 1.4s」（完整文字在 tooltip），语种徽章只显示目标语言「简中 ▾」。操作图标 24px 宽。
     - **关闭按钮默认不显示**（点浮窗外任意处即关闭）。设置「浮窗显示关闭按钮」（`inlineShowCloseButton`，默认 false）打开后、或窗口被固定时，右上角浮出关闭钮（`.cornerActions`，卡片色底）；此时结果区开头有右浮动占位 `.cornerSpacer`（22×18）让第一行绕开它，引用块、代码块、表格用 `display: flow-root` 不与占位重叠。浏览器扩展（非桌面）始终显示关闭钮。
     - **卡片上任何空白处都能拖动浮窗**（`handleDragMouseDown` 挂在卡片上）：四周留白、行与行之间、文字旁边和行间的空白，以及 dock 除按钮外的整行（`data-drag-anywhere`）。按在文字上仍是选字：`isOverText` 用 `document.caretRangeFromPoint` 找到光标处的字符，再看指针是否落在那个字的矩形内（放宽 3px）；按在滚动条上（`isOnScrollbar`）、按钮/链接/输入框/菜单或 `data-no-drag`（左右缩放边、朗读按钮、模式条）上都不拖。判定为空白时 `preventDefault()`，免得同时开始选字；移动超过 3px 才 `startDragging()`，没拖动就松开时清掉已有选区（和点空白处的老习惯一致）。双击 dock 空白处仍展开完整界面（`handleDragDoubleClick`）。拖走后 fit 发现窗口不在锚点上，会清掉 `anchorRef`，此后长高只往下长、不再被拉回选区旁。
     - **原文收纳成按钮**（段落图标，展开时高亮）：点击后在 dock **上方**展开 `.metaPanel`（全文 + 原文朗读）；思考芯片（`ThinkingChip`）点击后同样展开 `.thinkPanel`（推理文本）。两者都包在 `Fold` 组件里：Web Animation 把高度从 0 展到内容高度，同时淡入并上移 4px（280ms `cubic-bezier(0.16, 1, 0.3, 1)`）；收起时反向（200ms `cubic-bezier(0.4, 0, 0.6, 1)`，`fill: forwards`），播完才卸载。窗口高度跟着 `ResizeObserver` 平滑贴合。减少动态效果时直接出现 / 消失。推理内容**默认不展开**（`reasoningOpen` 默认 false），窗口不会随思考过程忽长忽短。词典模式（`isWordMode`）不显示原文按钮。
     - **语种徽章**没有底框：源语言与箭头（细线 svg）偏淡，目标语言加粗加深，像思考芯片一样是一段文字；悬停时浮出一层极淡的底色，菜单打开时换成淡靛蓝底、文字与 ▾ 变靛蓝，▾ 以回弹曲线 `cubic-bezier(0.34, 1.56, 0.64, 1)` 翻转朝上（选择器用 `data-lang-to` / `data-lang-caret`，不用 JSS 的 `$ref`）。
     - 语言菜单从徽章正上方弹出（`menuUp`，5 列两行），`useLayoutEffect` 按徽章中心定位并钳在卡片内。
     - 按钮去掉浏览器默认的黑色焦点框，只在键盘聚焦（`:focus-visible`）时显示一圈淡靛蓝。
     - 结果区上下各有一段落在内边距里的 `mask-image` 渐隐：内容放得下时没有任何效果，滚动时文字在卡片顶边下、dock 上淡出，而不是被拦腰截断。
   - 译文内容区（`.resultArea`）：首字前只展示三行斜向扫光骨架屏（不再有「正在翻译… / 正在思考…」状态行，进度看 dock 上的思考芯片与停止按钮）；流式时带靛蓝渐变呼吸光标；报错时展示带「重试 / 打开设置」按钮的柔和错误卡片。
   - **结果渲染**：只有 Action 的 `outputRenderingFormat === 'markdown'` 才走 `<Markdown>`（并补了标题、`code`/`pre` 横向滚动、表格、图片的样式）；其余一律按纯文本逐行渲染（单个换行保留、空行分段，光标跟在最后一个字后面）。词典模式（`isWordMode`）由 [inlineResultFormat.ts](src/common/components/inlineResultFormat.ts) 解析为词头 / 音标行（`[英语]·/…/`）/ 词性胶囊（`[n.]`）/ 小节标签（例句、词源、Examples…）。
   - **窗口贴合**：`ResizeObserver` → 单飞（running/queued）的 `fitOnce()`，高度随内容、宽度保留用户拖拽值（340–580），一次 `commands.setInlineLookupBounds` 原子改位置+尺寸。按 `placement` 锚定：`below` 顶边固定、内容长到放不下且上方放得下时翻到 `above`；`above` 底边固定（向上生长）。检测到窗口不在锚定位置（用户拖走了）就只做屏内钳制。`exiting` 或从未显示（`enterTick === 0`）时不贴合，避免和 Rust 的落位抢写。
   - **TTS**：两个 `SpeakerIcon` 以 `${enterTick}|原文|模式|exiting` 为 key，关闭、换词、切模式时重挂载即停止朗读。
   - 浮窗快捷键：`Esc` 解散关闭（模式条或语言菜单开着时先只收起它们；监听用捕获阶段，保证先于窗口自己的 Esc 处理）、`Ctrl/Cmd+C`（无局部选区时）一键复制全文、`Alt+1~4` 切换模式、`Ctrl/Cmd+Enter` 展开完整界面。
   - 注意：保留了 `InlineLookupProps` 所有可选字段兼容性（新增的 `renderFormat` / `isWordMode` / `placement` 以及 Phase B 的所有新字段都可省略），未破坏浏览器扩展 [src/browser-extension/content_script/InlineLookupContainer.tsx](src/browser-extension/content_script/InlineLookupContainer.tsx)。
   - **Phase B 新增**：
     - 结构：`.viewport`（100vh 弹性列）包住 `.frame`；`alignBottom`（锚定在选区上方时）让卡片贴窗口底边，窗口比卡片高时不会在底部留空。点击透明外边距 = 点外部（`onOutsideClick`，未固定则关闭）。只保留左右（E/W）调宽手柄。
     - 流式贴合：[inlineFit.ts](src/common/components/inlineFit.ts) 的 `fitPopupHeight()`——加载中窗口只增不减、按 24px 步进长高，完成时再一次性收紧到内容高度；结果区自动跟随到底部，用户向上滚动后停止跟随（`isScrolledToBottom`）。
     - 宽度记忆：用户拖宽后 800ms 防抖写入 `inlineLookupWidth` 并发 `configUpdatedEvent`；Rust 创建浮窗时读取（钳制 340–580）。
     - 语种徽章可点：`EN → 简中 ▾` 打开快捷目标语言菜单（`QUICK_TARGET_LANGS`：简中/繁中/EN/日/韩/法/德/西/俄），选择后发 `inline-lookup-set-target-lang`。润色模式不显示。
     - 思考：结果区顶部的流式思考抽屉（原 `ThinkingBlock`）已删除。模型思考、正文还没开始时结果区只显示骨架屏，计时在 dock 的 `ThinkingChip` 上；推理文本只在点击芯片后出现。
     - 错误卡片：[inlineErrors.ts](src/common/components/inlineErrors.ts) 的 `classifyInlineError(message, {status, online})` 归类为 auth / quota / rate / server / timeout / network / filter / unknown，给出中文标题、提示与主按钮（设置或重试）；原始报错收在「详情」里。额度不足优先判定（OpenAI 余额为 0 也返回 429）；限流会对同一原文+模式自动倒计时重试一次（可取消）。
     - dock 操作：复制 / **替换**（来源控件可编辑且结果完成时出现）/ 加载中「停止」/ 重试 / 朗读 / 固定 / 展开完整界面（均为图标，tooltip 写明快捷键）。
     - 固定状态下划新词：浮窗原地刷新（`refreshTick` → 一次极光扫光 + 结果淡入），不重放入场动画。
     - 快捷键：`Ctrl+Shift+C` 复制并关闭、`Ctrl+Shift+Enter` 替换原文；语言菜单打开时 `Esc` 只关菜单。设置 `inlineAutoCloseAfterCopy` 打开后，复制即关闭浮窗。

2. **[src/tauri/windows/InlineLookupWindow.tsx](src/tauri/windows/InlineLookupWindow.tsx)**（极简浮窗桌面容器）
   - 设置 `documentElement` 与 `body` 透明无滚动。
   - 挂载时立即向 `translator` 发送 `inline-lookup-ready` 解决首次懒创建窗口丢流式事件的竞态。
   - `inline-lookup-shown`：作废进行中的关闭（close token 自增）、记录 `showSeq` 与 `placement`、`exiting=false`、`enterTick+1` 重放入场。
   - `change-text`：记下 `pendingSource`，原文变了就立刻切骨架（不再改 `exiting`，卡片在显示前保持透明休眠）。
   - `translated-text-chunk` 经 [inlineSnapshot.ts](src/tauri/windows/inlineSnapshot.ts) 的 `acceptSnapshot()` 判定：`ignore`（发自新选区/新模式之前的旧快照）/ `pending`（原文对了，但 `text` 仍属上一次运行 → 保持骨架）/ `show`。从根上消除"新原文下闪一下旧译文"。
   - **浮窗显示期间始终置顶**（Rust `show_inline_lookup_window` 不再在显示后撤掉 topmost）：点别处时被激活的窗口不会盖住浮窗，解散动效才看得见；隐藏时撤掉。「固定」与置顶分开：`handleTogglePin` 调命令 `set_inline_lookup_pinned(pinned)` 写 Rust 的 `INLINE_PINNED`，它决定失焦不关闭与「已显示时原地刷新」（`keep_position`），关闭时清零。
   - 关闭（失焦 95ms / Esc / 关闭钮 / `inline-lookup-dismiss`）：等解体动效（`dissolveDuration(motionSpeed)` = 440ms ÷ 动画速度，从 `InlineLookup.tsx` 导出）再加 10ms 后调 `commands.dismissInlineLookupWindow(showSeq)`；期间若被重新显示则放弃隐藏。隐藏后 `exiting` 保持 `true`（透明休眠帧），下次 WebView2 恢复可见时首帧不会是旧卡片。
   - 将模式切换、重试、打开设置、展开完整窗口桥接到 `translator` 窗口与 Rust 命令；切模式时记 `pendingMode`（2s 兜底超时）并立刻切骨架。
   - **Phase B 新增**：
     - **首显补拉**：浮窗窗口由第一次显示懒创建，页面加载完时那次 `inline-lookup-shown` 早已发出。挂载后调 `commands.getInlineLookupShown()` 补取（窗口可见时返回最近一次 payload 的 JSON），按 `showSeq` 去重。缺了它首个浮窗会一直 `enterTick === 0`（休眠），卡在骨架高度、卡片底部被截断。
     - 结果缓存 [inlineResultCache.ts](src/tauri/windows/inlineResultCache.ts)：`InlineResultCache`（LRU 24 条，按 原文+模式）。完成且未被停止、未出错的结果入缓存；切到有缓存的模式时立即显示，并在 `inline-lookup-switch-mode` 里带上 `cached`，translator 直接接管这份结果而不重新请求；`heldRef` 让浮窗保持缓存显示直到 translator 追上。改目标语言时 `deleteTargetDependent()` 清掉依赖目标语言的条目（润色除外）。
     - 快照判定再加一层：`pendingTarget`（刚改目标语言、translator 尚未用新语言运行）→ 保持骨架。
     - 停止：`inline-lookup-stop`；被停止的结果不入缓存。重试会先删掉该条缓存。
     - 替换：**先**发 `commands.replaceSourceText(text)` **再**走关闭动画——隐藏后的 WebView 可能被挂起，晚发的 IPC 不会执行。

3. **[src/tauri/windows/ThumbWindow.tsx](src/tauri/windows/ThumbWindow.tsx)**（取词光球，光球重设计后）
   - 72×72 逻辑像素透明窗口正中一个 32px 圆盘，**按 Windows 11 原生控件来画**：图标是经典的「翻译」标记：**A 在左下、文 在右上，中间两道弧形箭头一来一回**。字用系统自带的字体——A 用 Segoe UI Variable Display Semibold（`font-variation-settings: "opsz" 36`，固定 Display 字形），文 用 Microsoft YaHei UI Bold；A 是中性墨色（浅色 `#4d4d4d`、深色 `rgba(255,255,255,0.82)`，CSS 变量 `--orb-ink`），文 是系统强调色。全部放在一个覆盖圆盘的 32×32 SVG 里，两个 `<text>` 用基线坐标按**字形墨迹**排好：A 墨迹 x 5.4–14.5、y 16.6–26.4（14px），文 x 16.2–26.6、y 5.0–15.4（10.75px），两字大小相当，整体居中。箭头是一个 `<path>`：以圆心为中心、半径 8.6 的两段四分之一圆弧，左上一段 184°→254° 指向 文，右下一段 4°→74° 指向 A，箭头是 1.7 长的折线，线宽 1.25、圆头圆角；颜色 `--orb-arrow`（浅色 `#8a8a8a`、深色 `rgba(255,255,255,0.5)`），比字淡一档，让两个字为主。这些坐标是用 GDI+ 从字体轮廓量出来的（`GraphicsPath.AddString` 取墨迹框与 `GetCellAscent` 基线），换字体或字号要重新量。圆盘是 Win11 弹出面的中性底色（浅色 `#fcfcfc`、深色 `#2c2c2c`）加 1px 发丝描边（`rgba(0,0,0,0.0578)` / `rgba(255,255,255,0.0837)`）和中性黑阴影（最远约圆盘下方 13px）。窗口比圆盘大一圈，阴影和动画都落在窗口内。
   - **系统强调色**：命令 `get_system_accent` 用 WinRT `UISettings::GetColorValue` 读整套强调色（`light3`/`light2`/`light1`/`base`/`dark1`/`dark2`/`dark3`），读不到时用 Win11 默认蓝。前端统一用 [src/common/systemAccent.ts](src/common/systemAccent.ts) 的 `accentVariables(palette, isDark)` 按 WinUI 的取法生成 CSS 变量：`--nt-accent`（AccentFillColorDefault：浅色主题 Dark1、深色主题 Light2）、`--nt-accent-rgb`（同色的 `r, g, b`，配 `rgba(var(--nt-accent-rgb), a)` 用）、`--nt-accent-text`（AccentTextFillColorPrimary：Dark2 / Light3）、`--nt-accent-alt` / `--nt-accent-alt2`（渐变用的相邻色阶）、`--nt-on-accent`（强调色上的字色：白 / 黑）。光球挂载时和每次 `thumb-shown` 都重读，浮窗每次显示（`enterTick` 变化）都重读，用户换了强调色不用重启。
   - 三层结构：`motion`（只负责入场/退场/绽开动画）→ `disc`（悬停/按下的变换与阴影）→ `glyph`。入场动画与悬停变换分在两层，互不覆盖（旧版 `animation: forwards` 会压住 `:hover` 的 transform）。
   - 状态全部由 Rust 事件驱动，不用 CSS `:hover`（窗口只在光标位于圆盘上时才可点击，离开后网页收不到 mouseleave，`:hover` 会卡住）：
     - **动画速度**：`thumb-shown` 带 `speed`，舞台上设 CSS 变量 `--nt-speed`，入场/退场/绽开的每个时长与延迟都写成 `calc(Xms / var(--nt-speed))`（`paced()`）；下面写的都是 1× 时的时长。悬停、按压这类状态反馈（167ms / 90ms）不随速度变。
     - `thumb-shown { fromX, fromY, speed }`：入场——从光标方向（±7px）滑出并以弹簧曲线放大（380ms），图标延迟 90ms 缩放淡入，随后一圈强调色光环扩散一次（720ms）。**不再有无限循环动画**。
     - `thumb-hover`（boolean）：悬停态——像 WinUI 强调色按钮：伪元素把纯色 `--nt-accent` 淡入（167ms，Fluent 减速曲线 `cubic-bezier(0, 0, 0, 1)`），两个字转 `--nt-on-accent`、箭头转 80% 不透明的 `--nt-on-accent`，圆盘轻微放大到 1.04、阴影略加深（仍为中性黑）。按下 `:active` 缩到 0.94，填充降到 86% 不透明（对应 AccentFillColorTertiary）。
     - `thumb-hide`：140ms 淡出缩小到 0.72（`cubic-bezier(0.4, 0, 1, 1)`），Rust 150ms÷动画速度 后隐藏窗口。
     - `thumb-open`：点击后"绽开"——保持填充态，先胀到 1.16 再扩到 1.7 并淡出（260ms，`cubic-bezier(0.16, 1, 0.3, 1)`），与浮窗卡片从同一圆心展开衔接。
   - 静态样式类要压过 react-jss 的函数样式（动态样式表插在静态表之后）时须加 `!important`（如浮窗的 `cardRevealing`）。

4. **[src/common/components/Translator.tsx](src/common/components/Translator.tsx)**（后台翻译引擎与完整版主窗）
   - 负责实际流式请求、历史记录、Action 管理与配置；向 `inline_lookup` 推送完整快照 `translated-text-chunk`。
   - 新增 `resultSourceText` / `resultMode` 状态：在 `beforeTranslate`、历史恢复、前进后退、清空时与 `translatedText` 同步更新，作为快照里的 `runText` / `runMode`，标明 `text` 属于哪一次运行。
   - 监听来自极简窗的 `inline-lookup-ready` / `inline-lookup-switch-mode` / `inline-lookup-retry` / `inline-lookup-open-settings`；打开设置时发 `inline-lookup-dismiss` 让浮窗自己走退场流程，不再直接调 `hideInlineLookupWindow`。
   - 在完整版顶栏（桌面端）新增一键切回极简浮窗的收起按钮。
   - **Phase B 新增**：
     - 快照增加 `runTarget`（`resultTarget`）、`reasoning`、`thinkingStartedAt` / `thinkingEndedAt`（墙钟毫秒）、`errorStatus`（HTTP 状态码 ≥400）。
     - 推理流：引擎的 `onReasoning` 回调（[abstract-openai.ts](src/common/engines/abstract-openai.ts) 处理 Responses API 的 `response.reasoning_summary_text.delta` / `response.reasoning_text.delta` 与 Chat API 的 `delta.reasoning_content ?? delta.reasoning`；[claude.ts](src/common/engines/claude.ts) 处理 `thinking_delta`）→ 150ms 缓冲后推送；首个正文 token、完成或出错时结束计时。
     - `popupRestoreRef`：收到带 `cached` 的切模式时，若模式、目标语言、原文都一致，就 `afterTranslate('stop')` 并直接采用缓存文本（`finishTrace('popup-restore')`）。
     - `popupTargetRef`：进润色前记住当前目标语言（润色把目标设为源语言），切回其它模式时恢复（优先用缓存条目的目标语言），用户在浮窗里选的语言不会因为润色来回一趟而丢失。
     - 语种检测提速（[src/common/lang/index.ts](src/common/lang/index.ts)）：`quickDetectLang()` 对明确的文字（假名、谚文、汉字简繁、泰、希腊、希伯来、带 ы/э 的西里尔）本地直接判定；其余按 引擎+原文 LRU 缓存 64 条，远程检测 400ms 超时即回退本地结果（迟到的远程结果仍会写入缓存）。

5. **[src/common/utils.ts](src/common/utils.ts)**
   - 桌面端默认开启 `alwaysShowIcons = true`、`useCompactLookup = true`、`autoHideWindowWhenOutOfFocus = true`。

6. **[src/tauri/utils.ts](src/tauri/utils.ts)**
   - 全局快捷键回调经 `onPressed()` 包装，只响应 `ShortcutEvent.state === 'Pressed'`（`tauri-plugin-global-shortcut` 2.x 按下、松开各回调一次，原先一次按键会取词两次）。

7. **[src/tauri/bindings.ts](src/tauri/bindings.ts)**
   - 手工补充了 `dismissInlineLookupWindow(showSeq)`、`setInlineLookupBounds(x, y, width, height)`，以及 Phase B 的 `expandInlineLookup()`、`replaceSourceText(text)`、`getInlineLookupShown()`（release 构建不会重新生成 bindings；跑一次 debug 构建会以 specta 生成的版本覆盖，内容应一致）。

7b. **设置项（Phase B）**：[types.ts](src/common/types.ts) / [settings-schema.ts](src/common/settings-schema.ts) / [utils.ts](src/common/utils.ts) / [Settings.tsx](src/common/components/Settings.tsx) / 三个 `translation.json`
   - `selectionReadMode: 'smart' | 'compat'`（默认 smart，设置页「取词方式：智能 / 兼容」）、`inlineAutoCloseAfterCopy`（默认 false，「复制后自动收起弹窗」）、`inlineShowCloseButton`（默认 false，「浮窗显示关闭按钮」，固定窗口时总会显示）、`inlineLookupWidth`（浮窗记忆宽度，无界面）。三者都只存本机，不在 WebDAV 同步白名单里。
   - **Phase C**：`selectionBlockedApps?: string`（设置页「在这些程序中不显示划词图标」，多行文本框）。每行一个进程名，也接受逗号/分号分隔；比较时忽略大小写、路径与 `.exe` 后缀。只影响光球，快捷键取词照常。同样只存本机。
   - **光球规则**（紧跟黑名单之后，均仅桌面端显示、只存本机）：
     - `orbPosition: 'selection' | 'cursor'`：默认 selection，「划词图标位置：选中文字旁 / 鼠标松开处」（`OrbPositionSelector`）。
     - `orbAvoidToolbars`：默认 true，「避开其他划词工具栏」。
     - `orbOffInFullscreen`：默认 true，「全屏程序中不显示划词图标」——按下点的顶层窗口铺满所在显示器（含任务栏区域）就不出光球：全屏/无边框全屏游戏、全屏视频、幻灯片放映、浏览器 F11。带标题栏的最大化窗口（自动隐藏任务栏时也会铺满）和桌面（`Progman` / `WorkerW`）不算。快捷键取词不受影响。
     - `motionSpeed`：默认 1.2，「动画速度」0.8× / 1× / 1.2× / 1.5× / 2×（`src/common/motionSpeed.ts` 的 `MOTION_SPEEDS`，读取时夹到 0.5–3）。光球入场/退场/绽开、浮窗展开与解体的时长都除以它；Rust 的 `config::motion_speed()` 同样缩放 `ORB_FADE` / `ORB_BLOOM`，并随 `thumb-shown.speed`、`inline-lookup-shown.motionSpeed` 下发给页面（每次显示都重读，改设置立即生效）。
     - `orbHideOnIdle` + `orbIdleSeconds`：默认 false / 8 秒（1–600）。
     - `orbHideOnLeave` + `orbLeaveDistance`：默认 false / 160 逻辑像素（40–2000）。
     - `orbHideOnScroll`、`orbHideOnKeyboard`、`orbHideOnOtherButtons`：均默认 false。
     - 秒数与距离只在对应开关打开时出现（`OrbNumberInput`，失焦时钳制）。
     - Rust 侧 `config.rs` 有同名 camelCase 字段；`mouse_hook::OrbRules::from_config` 在每次出光球时读一次存进 `Orb.rules`，改设置后下一次划词生效。

7c. **长文本确认与字体（Phase C）**
   - [inlineLongText.ts](src/common/components/inlineLongText.ts)：`INLINE_LONG_TEXT_CHARS = 8000`、`countChars`（按码点计数）、`isLongText`（去首尾空白后比较）、`formatCharCount`。有单元测试。
   - [Translator.tsx](src/common/components/Translator.tsx)：`externalOriginalText` 生效时，若是桌面端、启用紧凑浮窗且超过 8000 字，记下 `heldLongTextRef = { text, flag: translationFlag }` 与 `heldLongChars`。`translateText` 遇到同一原文且 `translationFlag` 未变时直接 `stopLoading()` 返回——**不发请求**；`forceTranslate()`（浮窗「仍然处理」或完整窗口的翻译按钮）让 flag 前进后放行并清除暂扣。快照里多一个 `heldChars`。
   - [InlineLookupWindow.tsx](src/tauri/windows/InlineLookupWindow.tsx)：收到带 `heldChars` 且原文相符的快照时清空结果、退出加载态，显示 `longTextChars` 提示卡；「仍然处理」= 切骨架 + 发 `inline-lookup-confirm-long`；「在完整界面打开」= `onExpand`（完整窗口里显示原文、不自动翻译）。新划词（`showSkeleton`）会清掉提示卡。
   - [InlineLookup.tsx](src/common/components/InlineLookup.tsx)：提示卡样式 `noticeBox` / `noticeBtn` / `noticePrimary`（靛蓝系，与红色错误卡同构）。卡片字体改为 `"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif`：拉丁字母走 Win11 的可变字体，中文落到雅黑 UI。
   - 切回已缓存模式时，`inline-lookup-switch-mode.cached` 额外带 `reasoning` / `thinkingMs`，translator 采用缓存结果时把思考时间写回为 `thinkingStartedAt = 0`、`thinkingEndedAt = thinkingMs`，「已思考 Xs」不再消失。浮窗写缓存时用 `!== undefined` 判断，0 起点不会被当成"没有思考"。

### 后端（Rust + Tauri v2）

8. **[src-tauri/src/mouse_hook.rs](src-tauri/src/mouse_hook.rs)**（新增：划词手势与光球生命周期）
   - 钩子回调只把左键按下/松开（附 `GetCursorPos` 与时间戳）投递到通道；光球可见时才额外投递移动、滚轮与右键/中键按下（`OtherPress`）。任何慢操作（Tauri 窗口查询、剪贴板）都在 `selection-hook-worker` 线程，避免超过 `LowLevelHooksTimeout` 被系统静默摘钩。
   - 资格判定见上方链路图；"文本类光标"= I 形光标或应用自绘光标（如编辑器左侧整行选择的反向箭头），系统标准箭头/手形/缩放/十字/忙碌/隐藏光标一律不触发。独占全屏用 `QUNS_RUNNING_D3D_FULL_SCREEN` 与 `QUNS_PRESENTATION_MODE` 判定（始终生效）——`QUNS_BUSY` 会因副屏任意无边框全屏窗口（视频、阅读器）而成立，不能用。无边框全屏另由 `platform::fullscreen_window_at()` 按**按下点的那个窗口**判定（`orbOffInFullscreen`）：实测《少女前线2：追放》（Unity，`UnityWndClass`）是 `WS_POPUP` 无标题栏、窗口矩形 = 显示器矩形，`SHQueryUserNotificationState` 只报 `QUNS_BUSY`，光标是游戏自绘的（不在标准光标列表里，会被当成"文本类光标"），UIA 读不到 → 旧逻辑出惰性光球。另外两道与设置无关的关卡：`cursor_confined_to_window_at()`（`GetClipCursor` 把光标关在按下点的窗口里——窗口化游戏、虚拟机）与惰性光球的 `cursor_is_ibeam() || 有插入符` 条件。
   - `GESTURE` 计数让三击只读一次选区；`READING` 互斥保证同一时刻只有一个取词。
   - **Phase C**：worker 记录 `sequence_text_cursor`——同一连击序列里任一次按下是文本光标，后续几击都算文本光标（Win11 记事本在第三击时把光标换成箭头，之前三击选整行不出光球）。`blocked_app_at(x, y)` 在出光球前查黑名单：`platform::process_names_at` 从 `WindowFromPoint` 的窗口沿 `GetAncestor(GA_PARENT)` 一直走到顶层窗口（`GA_ROOT`），收集沿途**每个不同进程**的文件名（`QueryFullProcessImageNameW`），任一在名单里就不出光球。这样能拦住嵌在别的程序窗口里的子窗口：WPS Office 整合模式下，外框 `OpusApp` 属于 wps.exe，表格区 `XLMAIN` / `EXCEL7` 属于 et.exe，所以填 `et.exe` 只屏蔽 WPS 表格、不影响 WPS 文字。匹配逻辑在纯函数 `is_blocked_app`（有单元测试）。
   - 光球：`show_orb` 记录命中区（`orb_origin` 算出的 36×DPI 方框，命中按其内切圆判定，比画出来的 32px 圆盘略大）与前台窗口，窗口按 `THUMB_WINDOW_LOGICAL_SIZE`（72）向四周扩出边距、圆心不变；`fade_out_orb` 发 `thumb-hide` 并在 150ms 后 `close_thumb`（`ORB_EPOCH` 防止误关新光球）；`dismiss_orb_now` 立即关闭（快捷键取词时）。
   - **光球重设计**：`ORB_HOVERED` + `set_orb_hovered(bool)`——worker 收到移动事件时判断光标是否在圆形命中区内，变化时调 `windows::set_thumb_hit_testable` 并发 `thumb-hover`。光球平时整窗点击穿透，只有光标在圆盘上时才接收点击，所以点光球旁边的文字不会被透明边距吞掉。显示时按当前光标位置初始化一次。
   - **光球寿命**（修复"有时很久、有时一下就没"；之后改为可配置——固定只有左键点别处与切前台会让光球消失，下面的按键 / 远离 / 空闲以及滚轮、右键·中键都由 `OrbRules` 控制、默认关闭）：
     - 旧的"打字"判定用 `GetLastInputInfo` 比钩子最后一次鼠标事件新——但触控板搭着手指、笔、钩子收不到的鼠标报告、后台程序注入的按键都会刷新它，光球随机秒消失；按住 Shift 扩选时键盘自动重复也会立刻触发。现改为 `platform::start_key_watch()`（出光球时记下已按住的键并清空"按下过"位）+ `key_pressed_since_watch()`（`GetAsyncKeyState` 扫 0x08–0xFE，跳过鼠标键与保活工具常用的 F13–F24；出光球时已按住的键要先松开才算）。只在 `rules.keyboard` 打开时启动。
     - 远离：`Orb::distance_from_zone` = 到选区矩形（`sel_left..sel_right × sel_top..sel_bottom`，双击/三击为点击点 ±14）与到光球圆心两者取小，超过 `rules.leave_distance`（设置值，默认 160 逻辑像素 `ORB_LEAVE_DISTANCE_DEFAULT`）才淡出——回头重读刚选的句子不会赶走光球。
     - 空闲：`Orb.active_at` 在光标于圆心 `ORB_NEAR_DISTANCE`（64）内移动时刷新，`rules.idle`（设置值，默认 8s `ORB_IDLE_TIMEOUT_DEFAULT`）从它算起；悬停在光球上不计时。
     - 前台：`GetForegroundWindow` 在激活切换的瞬间会返回 0，不算"切走"；出光球时前台为 0 则采用之后第一个非 0 窗口。
     - worker 的 `orb_housekeeping` 由 `next_housekeeping` 节流为每 40ms 一次（`ORB_HOUSEKEEPING_INTERVAL`，也是 `recv_timeout`），不随每个鼠标移动事件扫一遍键盘。
   - **光球位置与避让**：
     - 读取线程在手势判定前（`orbPosition` 为 selection 时）调用 `selection::selection_lines()`：smart 模式下 UIA `TextPattern.GetSelection` + `GetBoundingRectangles`，物理像素，每行一个矩形。`trusted_lines` 要求各行外扩 32×DPI（`SELECTION_RECT_SLACK`）后的并集包含松开点，否则当作过期选区不用。
     - `selection_candidates(lines, scale, work)`：末行行尾右侧（垂直居中，间距 `ORB_BESIDE_GAP` 2px）→ 末行下方右对齐 → 首行上方左对齐 → 首行左侧；放不进工作区的跳过，全都不行就钳制第一个。`cursor_candidates`：`orb_origin` → 松开点右下 → 左上。选区包围盒 `sel_*` 改用这些行矩形，光球从行尾"冒出"。
     - `spot_taken(spot, size, scale, app)` 查圆心与四角（内缩 4px）五个点：`platform::foreign_window_at`（`WindowFromPoint` → `GA_ROOT` 既不是来源窗口也不是本程序窗口，例如别的划词软件的浮条），或 `selection::app_controls_at` → `uia::controls_at`（`ElementFromPoint` 及其最多两层父元素是 Button / SplitButton / CheckBox / ToolBar / Menu / MenuBar / MenuItem / ToolTip，例如 Antigravity 选中文字后的 Quote / Side Question 浮条）。
     - `recheck_orb_spot(epoch, candidates)`：`ORB_AVOID_RECHECKS` 依次睡 250 / 400 / 600ms 再查；当前位置被占且光标不在光球上时，按 epoch 改 `ORB.left/top`，`show_thumb` 带上从旧位置指向新位置的方向重放入场；挪动期间光球已淡出则再关一次窗口。
   - 点击光球 → `activate_orb` 先 `bloom_orb()`（取走 `ORB`、立刻恢复点击穿透、发 `thumb-open`，`ORB_BLOOM` = 260ms÷动画速度 后按 epoch 关窗），再以选区纵向范围计算 `LookupAnchor { x, top: min(sel_top, 点击点), bottom: max(sel_bottom, 点击点), origin: Some(光球圆心) }`，浮窗不会盖住刚选的那几行，并从光球处展开。
   - **Phase B**：`ORB_TEXT: Mutex<Option<String>>`（`None` = 惰性光球）；光球位置由纯函数 `orb_origin(press, release, multi_click, scale, work_area)` 计算（有单元测试），工作区来自 `platform::work_area_at`（`GetMonitorInfoW`）；惰性光球点击后在新线程里 `platform::restore_foreground(orb.foreground)` → 等 60ms → 复制取词 → 打开浮窗。

9. **[src-tauri/src/selection.rs](src-tauri/src/selection.rs)**（新增：保留剪贴板的取词）
   - Windows：`INPUT_LOCK` 串行化 → 快照剪贴板全部 HGLOBAL 格式 + 增强图元（跳过 GDI 句柄类与私有格式；250ms / 单格式 32MB / 总 64MB 上限，超限放弃取词而不是丢用户剪贴板）→ 记录 `GetClipboardSequenceNumber` → `SendInput` 发 Ctrl+C（先松开用户按住的修饰键，Alt/Win 按住时先发掩码键 `0xE8` 防止菜单/开始菜单弹出）→ 最多等 450ms 序号变化；**没变化就直接返回空串且完全不碰剪贴板** → 读 `CF_UNICODETEXT` → 原样写回快照并打上 `ExcludeClipboardContentFromMonitorProcessing`、`CanIncludeInClipboardHistory=0`、`CanUploadToCloudClipboard=0`。
   - 其它平台回退到 `get-selected-text` crate。
   - **Phase B**：
     - `mod uia`：MTA `CoInitializeEx`（`ComScope` 守卫）→ `CUIAutomation` → `IUIAutomation2` 设连接 600ms / 事务 400ms 超时（避免卡在无响应程序上）→ `GetFocusedElement`。`CurrentIsPassword` 为真时返回 `Probe::Protected`，任何方式都不读；`ValuePattern.CurrentIsReadOnly` 判断可编辑（取不到时看 `GetGUIThreadInfo` 是否有插入符）；`TextPattern.GetSelection` → 各段 `GetText(200000)`。
     - `smart_mode()`、`probe_selection()`、`focus_has_caret()`、`read_selection()`（快捷键用，见上）。
     - **Phase C**：`selection_anchor()` → `uia::selection_bounds()`（`TextRange.GetBoundingRectangles` 的 SAFEARRAY<double>，每 4 个数一个矩形，取最后一个的左端与所有矩形的上下沿）或 `uia::caret_bounds()`（`GetGUIThreadInfo` 的 `rcCaret` 经 `ClientToScreen`）。需要 `Win32_System_Ole` feature。
     - `paste_text(text)`：快照剪贴板 → 写入文本并打历史排除标记 → `Ctrl+V` → 等 350ms（浏览器/Electron 异步读剪贴板）→ 原样还原。`send_ctrl_chord(key)` 与 `mark_excluded_from_history()` 由复制、粘贴共用。

10. **[src-tauri/src/windows.rs](src-tauri/src/windows.rs)**
    - `show_translator_window_with_selected_text_command`：先 `dismiss_orb_now()`，在 `spawn_blocking` 中取词（不占 async 运行时线程），紧凑模式下走 `open_compact_lookup`。
    - `open_compact_lookup(text)` / `open_compact_lookup_at(text, anchor)` / `open_lookup_with_text(text, anchor)`：**先** `send_text` 再显示窗口；关闭紧凑模式时回退完整窗口。
    - `place_inline_lookup_window`：用鼠标所在显示器的缩放与工作区，按骨架高度 `INLINE_SKELETON_HEIGHT = 236`（逻辑像素）决定 `below` / `above`，宽度沿用用户值并钳制到 340–580，`set_window_bounds`（Windows 上 `SetWindowPos` 连调两次，跨 DPI 时钉死尺寸）。
    - `INLINE_SHOW_SEQ`：每次显示自增，随 `inline-lookup-shown` 下发。
    - 新命令 `dismiss_inline_lookup_window(show_seq)`（只在 `show_seq` 为 0 或仍是最新一次显示时隐藏）、`set_inline_lookup_bounds(x, y, width, height)`（物理像素，原子落位）、`set_inline_lookup_pinned(pinned)`（固定 / 取消固定）。
    - `get_thumb_window` / `show_thumb(x, y, size, from)` / `close_thumb`：`THUMB_WINDOW_LOGICAL_SIZE`（72×72）`.transparent(true).shadow(false)` 透明窗口；`show_thumb` 用 `SetWindowPos` 一次给出物理位置与尺寸（任何 DPI 下圆盘都在钩子认为的圆心），隐藏时同步 `set_webview_visibility(false)` 降闲置占用，显示时触发 `thumb-shown { fromX, fromY }`。
    - **光球重设计**：`THUMB_HWND`（`AtomicIsize`）缓存光球 HWND，worker 线程切换命中测试不必往返主线程。`apply_thumb_ex_style(hwnd, hit_testable)` 每次都补上 `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_LAYERED`，并按需加/去 `WS_EX_TRANSPARENT`；`set_thumb_hit_testable(bool)` 是给 `mouse_hook` 的入口。
    - `LookupAnchor` 新增 `origin: Option<(i32, i32)>`（浮窗展开的起点，物理像素）。`place_inline_lookup_window` 把它换算成 `InlinePlacement.originX`（相对窗口左边）与 `originY`（below 时相对窗口上沿、above 时相对窗口下沿，向下为正——都是浮窗生长时不动的那条边）；没有 `origin`（快捷键、IPC）时用锚点 x 与浮窗贴着的那条选区边。
    - `get_inline_lookup_window`：透明无边框无系统阴影（宽度取 `inlineLookupWidth`，钳制 340–580，默认 412；`min(340, 124)`、`max(580, 560)`）。
    - **Phase B**：
      - 光球窗口加 `WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`，`show_thumb` 用 `SW_SHOWNOACTIVATE` + `HWND_TOPMOST` 显示，严格放在 `(x, y)`（偏移已移到 `mouse_hook::orb_origin`）；`close_thumb` 额外原生 `SW_HIDE`。
      - `SOURCE_EDITABLE` / `set_source_editable()`：本次取词来源是否可编辑，随 `inline-lookup-shown.sourceEditable` 下发。
      - `inline-lookup-shown` 增加 `inPlace`（固定且已显示时原地刷新）；`LAST_INLINE_SHOWN` 保存最近一次 payload，供命令 `get_inline_lookup_shown` 补发给晚加载的页面。
      - `expand_inline_lookup`：记下浮窗位置尺寸（`LAST_INLINE_BOUNDS`），完整窗口打开在卡片左上角（`INLINE_FRAME_PADDING = 12`，未开启「记住窗口位置」时），钳制到工作区。
      - `show_inline_lookup_window_command`（收起）：有 `LAST_INLINE_BOUNDS` 就回到原处，否则放在完整窗口左上角；`place_inline_lookup_window` 开始新落位时清空它。

10b. **[src-tauri/src/insertion.rs](src-tauri/src/insertion.rs)**（Phase B）
    - 新命令 `replace_source_text(text)`：关闭浮窗 → 等 60ms → `refocus_source_window()`（最多 4 次聚焦，或来源窗口已在前台即可）→ 等 120ms → `selection::paste_text`。
    - 修复 `parse_hwnd`：`active-win-pos-rs` 依赖的旧版 `windows` crate 把 HWND 打印成**十进制** `HWND(66362)`，原代码当十六进制解析，句柄错误导致 `focus_window` 报 "failed to get target thread id"，原有的「插入译文」同样受影响。现在 `0x` 前缀按十六进制，否则按十进制（有单元测试）。

10c. **[src-tauri/src/config.rs](src-tauri/src/config.rs)**：`Config` 增加 `selection_read_mode`、`inline_lookup_width`。

11. **[src-tauri/src/main.rs](src-tauri/src/main.rs)**
    - 旧的 `bind_mouse_hook` 及 `SELECTED_TEXT` / `PREVIOUS_*` / `RELEASE_THREAD_ID` 全部移除，改为 `mouse_hook::bind_mouse_hook()`；`is_click_on_thumb` 不再存在（命中由 `mouse_hook.rs` 的光球矩形负责）。
    - `launch_ipc_server` 紧凑模式改走 `windows::open_compact_lookup`。
    - `automatic_update_checks_enabled()` 固定返回 `false`，防止上游自动更新把自定义版本覆盖回原版。
    - **WebView2 崩溃自愈**（`windows::watch_webview_failures`，注册在翻译窗口、光球窗口与浮窗上）：用 `webview2-com`（与 wry 同版本 0.39.1，类型通用）给 `ICoreWebView2` 挂 `ProcessFailed`。**浏览器进程退出**（`BROWSER_PROCESS_EXITED`）时所有 webview 都死了——光球不再出现、任何窗口打开都是白屏，且无法原地复活——于是 `relaunch_after_webview_failure()` 先 `tauri_plugin_single_instance::destroy`（否则新进程会把自己交给正在退出的旧进程）、`cleanup_before_exit()`，再用原参数加 `--webview-recovery=N` 重启自己并 `exit(0)`。启动 60 秒内又崩算连续，N 累加；超过 3 次不再重启，改发通知说明原因。新进程带这个参数时先等 2N 秒再启动，给注入工具时间稳定下来。渲染进程崩溃或无响应只 `Reload()` 该页。实测案例：开机时 RivaTuner Statistics Server（MSI Afterburner 的 OSD）把 `RTSSHooks64.dll` 注入 msedgewebview2.exe，浏览器进程访问违规崩溃（Crashpad 报告在 `%LOCALAPPDATA%\xyz.yetone.apps.openai-translator\EBWebView\Crashpad\reports`，`watson_metadata` 里写着 `ProcessType=browser`、`ModuleName=RTSSHooks64.dll`）。
    - **所有窗口共用一个 WebView2 环境**（`windows::shared_webview_environment`，在 `checked_build` 里生效，所以新窗口一律用 `checked_build` / `build_window` 创建）：wry 默认给每个窗口单独建环境，每次都选当时最新的运行时。系统在后台更新运行时后，数据目录还被旧版浏览器进程占着，之后新建的窗口就会以 `0x80010108`（RPC_E_DISCONNECTED）失败。现在新窗口沿用已有窗口的环境，整个程序一直用启动时的版本，下次启动再换新版。
    - **建窗失败的处理**（`handle_webview_build_failure`）：已有别的窗口，或启动时遇到 `0x80010108`，就走上面的 `relaunch_after_webview_failure()` 自动重启（最多连续 3 次）。只有运行时真的缺失或损坏，或者重启次数用完，才弹「missing or broken」对话框。
    - **翻译窗口是否显示只由 Rust 决定**：setup 在非 `--silently` 启动时显示它，托盘、快捷键、浮窗按需显示。`TranslatorWindow` 的 `useMemoWindow` 固定 `show: false`——原来按 `!settings.runAtStartup` 由页面自己再显示一次，开机时配置读取若返回空（`get_config_content` 读失败时回退 `{}`），就会把自启动的窗口弹出来。`get_config_content_by_app` 读失败时会重试 5 次（每次 40ms），避免开机时杀毒扫描或本应用自己的原子保存（写 `config.json.tmp` 再 rename）占用文件导致页面拿到空配置。
    - 单实例回调（`tauri_plugin_single_instance::init`）：再次启动（桌面快捷方式 / 开始菜单）时直接 `show_translator_window(false, false, true)` 调出完整窗口，不再只弹"已在运行，请到托盘找"的通知；带 `--silently` 的重复自启动则保持静默。这样即使托盘图标丢失，用户双击快捷方式也总能找回应用。

12. **[src-tauri/Cargo.toml](src-tauri/Cargo.toml)**
    - `windows` crate 新增 WinRT 特性 `UI`、`UI_ViewManagement`（`get_system_accent` 读系统强调色）。
    - Windows 依赖新增 `webview2-com = "0.39.1"`（必须与 `Cargo.lock` 里 wry 用的版本一致，`webview.controller()` 返回的类型才能直接用）。
    - `windows` crate 新增特性：`Win32_System_DataExchange`、`Win32_System_Memory`、`Win32_System_SystemInformation`、`Win32_UI_Input_KeyboardAndMouse`、`Win32_UI_Shell`、`Win32_UI_HiDpi`、`Win32_Graphics_Gdi`，Phase B 加 `Win32_UI_Accessibility`、`Win32_System_Com`。

13. **[src-tauri/tauri.conf.json](src-tauri/tauri.conf.json)**
    - 关闭 `plugins.updater.active` 与 `bundle.createUpdaterArtifacts`。

---

## 5. 跨窗口事件通信契约

**架构核心**：隐藏的 `translator` 窗口是唯一的状态源与翻译执行引擎；`inline_lookup` 与 `thumb` 是纯轻量展示与交互层。修改或新增功能时请遵守以下事件契约：

| 事件名 | 方向 | Payload / 行为 |
| :--- | :--- | :--- |
| `change-text` | Rust → 全局广播 | `string`：新选中的原文。**总在窗口显示之前发出**。`translator` 触发翻译，`inline_lookup` 记 `pendingSource` 并立刻切入骨架屏。 |
| `translated-text-chunk` | `translator` → `inline_lookup` | `{ text, originalText, sourceLang, targetLang, actionMode, actionName, provider, done, isLoading, error, errorStatus?, runText, runMode?, runTarget?, renderFormat?, isWordMode, reasoning?, thinkingStartedAt?, thinkingEndedAt? }`。`runText` / `runMode` / `runTarget` 是 `text` 所属那次运行的原文、模式与目标语言（与 `originalText` / `actionMode` / `targetLang` 不一致 = 新运行尚未开始，浮窗保持骨架）；`renderFormat` 为当前 Action 的 `outputRenderingFormat`；`isWordMode` 为词典模式；`reasoning` 为推理文本，`thinking*` 为墙钟毫秒（从缓存恢复时为 `0..thinkingMs`）；`errorStatus` 为 HTTP 状态码；`heldChars`（Phase C）有值表示该原文超过 8000 字、正等待确认，浮窗显示长文本提示卡。 |
| `inline-lookup-ready` | `inline_lookup` → `translator` | `{}`：极简窗首次挂载或重新显示时主动拉取最新快照，消除冷启动竞态。 |
| `inline-lookup-shown` | Rust → `inline_lookup` | `{ showSeq: number, placement: { placement: 'below' \| 'above', originX, originY, anchorX, anchorTop, anchorBottom, gap, workX, workY, workWidth, workHeight, scale } \| null, inPlace: boolean, sourceEditable: boolean, motionSpeed: number }`（物理像素）。`motionSpeed` 是当前动画速度，展开与解体的时长都除以它。`originX` / `originY` 是卡片展开的起点（光球圆心），见 `windows.rs` 的 `LookupAnchor.origin`；前端用 `revealOrigin()` 换算到卡片坐标。`placement` 为 `null` 表示沿用原位置（已固定的浮窗再次显示）；`inPlace` 为真时只原地刷新（`refreshTick`），不重放入场；`sourceEditable` 决定是否显示「替换」。前端据此作废进行中的关闭、重放入场、锚定生长方向。首次显示会创建窗口，页面来不及收这个事件，靠 `getInlineLookupShown()` 补取。 |
| `inline-lookup-dismiss` | `translator` → `inline_lookup` | `{}`：请浮窗走正常退场流程（动画 → `dismissInlineLookupWindow`）。打开设置页时使用。 |
| `inline-lookup-switch-mode` | `inline_lookup` → `translator` | `{ mode: 'translate' \| 'polishing' \| 'summarize' \| 'analyze', cached?: { source, text, targetLang?, isWordMode, reasoning?, thinkingMs? } }`：切换 Action 并立即重新流式生成；带 `cached` 时 translator 直接采用这份结果（含思考时长），不重新请求。 |
| `inline-lookup-confirm-long` | `inline_lookup` → `translator` | `{}`（Phase C）：用户确认处理被暂扣的长文本，translator 调 `forceTranslate()` 放行。 |
| `inline-lookup-stop` | `inline_lookup` → `translator` | `{}`：中止当前请求（`abort('stop')`），保留已生成的部分。 |
| `inline-lookup-set-target-lang` | `inline_lookup` → `translator` | `{ lang: LangCode }`：改目标语言（同时 `stopAutomaticallyChangeTargetLang`）并重新运行。 |
| `inline-lookup-retry` | `inline_lookup` → `translator` | `{}`：调用 `forceTranslate()` 绕过缓存重新生成。 |
| `inline-lookup-open-settings` | `inline_lookup` → `translator` | `{}`：打开完整窗口并直接切到设置页，同时通过 `inline-lookup-dismiss` 收起极简窗。 |
| `thumb-shown` | Rust → `thumb` | `{ fromX: -1\|0\|1, fromY: -1\|0\|1, speed: number }`：光球重放入场（从光标方向滑出），同时清除退场/悬停态；`speed` 是动画速度，入场/退场/绽开的时长都除以它。 |
| `thumb-hover` | Rust → `thumb` | `boolean`：光标进入/离开圆形命中区。同时 Rust 切换窗口的点击穿透。 |
| `thumb-hide` | Rust → `thumb` | `()`：播放 140ms 退场动画；Rust 150ms 后隐藏窗口（都是 1× 时长，实际除以动画速度）。 |
| `thumb-open` | Rust → `thumb` | `()`：光球被点击，播放 260ms"绽开"；Rust 260ms 后隐藏窗口，浮窗同时从圆心展开（1× 时长，实际除以动画速度）。 |

**相关命令**（`src/tauri/bindings.ts` → Rust）：

| 命令 | 说明 |
| :--- | :--- |
| `dismissInlineLookupWindow(showSeq)` | 浮窗退场动画结束后调用；只有 `showSeq` 仍是最新一次显示（或为 0）才隐藏，防止"关闭途中被新划词重新打开"后又被旧关闭隐藏。 |
| `setInlineLookupBounds(x, y, width, height)` | 物理像素，一次 `SetWindowPos` 同时改位置与尺寸。浮窗贴合内容时只用它，不要再分开调 `setSize` / `setPosition`。 |
| `hideInlineLookupWindow()` | 无条件立即隐藏（保留给其它调用方；浮窗自身不再使用）。 |
| `getInlineLookupShown()` | 浮窗可见时返回最近一次 `inline-lookup-shown` payload 的 JSON 字符串，否则空串。浮窗页面挂载后调用一次，补上首显事件。 |
| `expandInlineLookup()` | 展开到完整窗口：记住浮窗位置，完整窗口开在卡片处。浮窗随后自己走关闭动画。 |
| `replaceSourceText(text)` | 用结果替换来源程序里的选区（关闭浮窗 → 聚焦来源窗口 → 剪贴板粘贴并还原）。返回 `Result<null, string>`。必须在浮窗隐藏**之前**发出。 |

> **提示**：新增前端与后台之间的轻量交互，优先走 `emitTo` / `listen` 事件，无需改动 `tauri-specta` 命令表；若确实要新增 `#[tauri::command]`，记得跑一次 debug 构建以更新 `src/tauri/bindings.ts`，或像 Phase A 一样按现有格式手工补上并在 `main.rs` 的 `collect_commands!` 中注册。

---

## 6. 视觉与动效设计规范

后续迭代 UI 请尽量延续以下视觉语言，保持整体协调：

- **材质与层次**
  - **Light**：暖瓷白渐变 `rgba(255,255,255,0.975) → rgba(249,250,253,0.97)`，外描边 `rgba(15,23,42,0.085)`，顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.95)`。
  - **Dark**：深曜石渐变 `rgba(26,27,34,0.97) → rgba(19,20,26,0.97)`，外描边 `rgba(255,255,255,0.10)`，顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.08)`。
  - **强调色**：**跟随 Windows 系统强调色**（见上文 `accentVariables`），浮窗与光球共用同一组 CSS 变量，不再写死任何色值。浮窗里原来的靛蓝都换成了 `--nt-accent`：选中的图标按钮与语言项是强调色字 + 9%~18% 的强调色底，词性标签、思考面板与引用的左边线、键盘焦点环、骨架屏的扫光都用 `rgba(var(--nt-accent-rgb), a)`；流光条与光标是 `--nt-accent` → `--nt-accent-alt` → `--nt-accent-alt2` 的同色系渐变（不再有紫、青）；提示框正文用 `--nt-accent-text`（深色主题再与白色 28% 混合）；主按钮是 WinUI 强调色按钮（强调色底 + `--nt-on-accent` 字）。成功反馈仍用翠绿（`#10b981` / `#6ee7b7`），错误仍用红色。
- **圆角与间距**
  - 外层阴影缓冲 `12px`，卡片主圆角 `16px`，模式轨道 `10px`，内部胶囊/按钮 `7.5px ~ 8px`。
- **动效曲线**
  - 窗口入场：`240ms cubic-bezier(0.16, 1, 0.3, 1)`（丝滑减速阻尼）
  - 窗口退场：`130ms cubic-bezier(0.4, 0, 1, 1)`（利落收起）
  - 弹簧交互（滑块、图钉、光球、复制变形）：`240ms~280ms cubic-bezier(0.34, 1.56, 0.64, 1)`（轻微过冲回弹）
  - **动画速度**（`motionSpeed`，默认 1.2×）：光球与浮窗的入场、展开、收起、解体时长都除以它；下面写的是 1× 时的数值。
  - 光球 → 浮窗展开（光球重设计）：浮窗卡片用 Web Animations 播放 460ms `cubic-bezier(0.16, 1, 0.3, 1)`——`clip-path: circle()` 从光球半径 16px 长到覆盖最远角 +64px，同时以光球圆心为 `transform-origin` 从 0.9 放大到 1，透明度在前 24% 内到 1；卡片内带 `data-reveal` 的行（右上角按钮、结果区、信息行、底栏）依次延迟 40ms + 40ms×序号淡入并位移 4px（300ms）。此时卡片的 CSS `cardEnter` 被 `cardRevealing` 关掉；没有 `placement`（如从完整界面收起）或系统开启"减少动态效果"时仍用 `cardEnter`。
  - 浮窗 → 关闭（解体）：**从展开的起点开始、沿展开的方向解体**。展开是从原点（光球圆心；没有光球时是卡片左上角 (18, 18)）向外长出一个圆，关闭则是在同一个原点开一个向外扩大的「洞」：`frame`（卡片外 12px 的阴影缓冲层）上挂 `mask-image: radial-gradient(circle at 原点, transparent var(--nt-dissolve-radius), #000 calc(var(--nt-dissolve-radius) + 56px))`，用 Web Animations 让注册过的自定义属性 `--nt-dissolve-radius`（`CSS.registerProperty`，`<length>`，否则渐变不能插值）在 440ms 内从 -56px 走到 frame 的最远角，曲线是 Fluent 的 easy ease `cubic-bezier(0.33, 0, 0.67, 1)`。56px 的软边让卡片像被「吹散」而不是被硬切。遮罩放在 frame 而不是卡片上，是因为卡片上的 mask 会按 border-box 裁掉阴影，第一帧阴影就会突然消失。同时每个 `data-reveal` 行在软边碰到它时开始淡出、模糊 2px、朝远离原点的方向漂移 4px，到洞扫过它一半时消失（`bezierTimeFor` 反解曲线算出这两个时刻），所以内容是一行行先散开，玻璃底再被扫掉。卡片挂 `cardDissolving`（透明休眠），解体期间用一个 opacity 1→1 的动画顶住。`DISSOLVE_DURATION` 440ms（1×；`dissolveDuration(speed)` 换算），窗口在解体结束后再等 10ms 隐藏。浏览器不支持 `CSS.registerProperty` 或系统开启"减少动态效果"时仍用 130ms 的 CSS `cardExit`。重新显示时清理函数取消动画并移除 frame 的遮罩，再播展开。
  - 光球：Windows 11 原生风格——32px 中性圆盘，A 在左下、文 在右上、中间两道弧形箭头（A 中性墨色、文 系统强调色、箭头浅灰，Segoe UI Variable + 微软雅黑 UI）；悬停填充纯色强调色、字和箭头都转白（深色主题转黑）。阴影只用中性黑的柔和三层（发丝描边 + 贴地阴影 + 环境阴影），全部落在 72px 窗口之内。

---

## 7. 本机关键避坑清单（必读！）

1. **⚠️ PowerShell 脚本执行策略限制**
   - 本机默认禁止执行 `.ps1`，在 PowerShell 中直接敲 `npm` / `pnpm` 会报错；**请始终调用 `npm.cmd` 或 `& "$env:APPDATA\npm\pnpm.cmd"`**。
2. **⚠️ `D:\.workspace` 的 `Low Mandatory Level` 继承陷阱**
   - `D:\.workspace` 父目录带有 `Mandatory Label\Low Mandatory Level:(OI)(CI)(NW)`。如果新复制到 `@Tools` 下的 `.exe` 继承了低完整性标记，Windows 会将其强制运行在低完整性沙箱中，导致无法读写 `%TEMP%` 或初始化 WebView2 而闪退。
   - **每次部署/替换 `.exe` 后必须执行 `icacls <exe> /setintegritylevel H`（目录用 `(OI)(CI)H`）**，且切勿修改 `D:\.workspace` 自身权限。
   - **为什么是 `H` 而不是 `M`**：本机关闭了 UAC（`EnableLUA=0`），资源管理器、任务栏、记事本等所有桌面程序都运行在 **High** 完整性。若把 exe 标成 `M`，翻译器会被压到 Medium，比桌面低一级，Windows UIPI 会同时拦截：
     - `Shell_NotifyIcon` 向 High 级资源管理器注册托盘 → **托盘图标不出现**（`tray-icon` 库对注册失败静默忽略，不报错）；
     - `WH_MOUSE_LL` 低级鼠标钩子收不到发往 High 窗口的输入 → **划词不出光球**；
     - `SendInput` 模拟 `Ctrl+C` 取词与一键插入译文 → 对 High 窗口无效。
     - 结果是进程活着却没有任何入口（"卡住实例"）。
   - 标成 `M` 的程序打开网页时还会触发 Edge 的提示「现有实例正在以提升的权限运行」：它拉起的 Edge 是 Medium，没法把链接交给已在运行的 High Edge。博览Liber 就这样中招过（2026-12-16），Liber、MangaMax、Blender 的 exe 已改标 `H`。以后放进 `D:\.workspace` 的新程序也要标 `H`。
   - 进程实际完整性 = min(父进程级别, exe 标签级别)，所以标 `H` 只是去掉上限：在开启 UAC 的机器上由资源管理器（Medium）启动仍是 Medium，不会提权。
   - 自检命令：`icacls D:\.workspace\@Tools\NextAI-Translator\app\app.exe | Select-String Mandatory` 应显示 `High Mandatory Level`；托盘图标首次注册成功后，`HKCU:\Control Panel\NotifyIconSettings` 下会出现 `ExecutablePath` 指向该 exe 的条目。
3. **⚠️ 搬动仓库目录后要重装依赖、改快捷方式**
   - pnpm 在 Windows 上的 `node_modules` 链接是**绝对路径**，搬目录后全部失效：在新目录执行 `$env:CI = 'true'; pnpm.cmd install --offline --frozen-lockfile --config.confirmModulesPurge=false`（不设 CI 时它会弹确认并直接退出，什么也不做）。
   - 运行目录变了还要同步：两个快捷方式、Run 自启项、Uninstall 的 `DisplayIcon` / `InstallLocation` / `UninstallString`、`HKCU\Software\yetone\NextAI Translator` 的默认值，以及 `app` 目录与 exe 的 H 完整性。
   - 当前会话的工作目录无法重命名（"in use"），只能把里面的内容搬走，空目录留到会话结束后再删。
4. **⚠️ 严禁从 AI 隔离终端直接拉起桌面 GUI**
   - AI 的命令执行环境位于独立的隐藏桌面（`exebox-...`）。从终端启动的 `app.exe` 会跑在隐藏桌面上，用户在真实桌面看不到窗口和托盘，而且因为 `tauri-plugin-single-instance` 单实例锁会阻止用户在真实桌面启动。
   - 部署完毕后应确认后台无隐藏 `app.exe` 进程，**请用户自己双击桌面快捷方式或 `app.exe` 启动**。
   - 若 AI 具备 computer use（桌面操控）能力，可用其 `open_application("NextAI Translator")` 在**真实桌面**启动并自行实测（托盘图标、记事本划词出光球、点光球弹出译文）；结束旧进程需先征得用户同意。
5. **⚠️ 透明无边框窗口尺寸同步**
   - 修改 `ThumbWindow` 圆球大小时，须同时核对：`ThumbWindow.tsx` 的 `DISC`（圆盘直径）、`windows.rs` 的 `THUMB_WINDOW_LOGICAL_SIZE`（窗口须容下"圆盘 × 悬停放大 + 最远阴影"，否则又会出现方形裁切边）、`mouse_hook.rs` 的 `ORB_LOGICAL_SIZE`（命中区，略大于圆盘）/ `ORB_SIDE_OFFSET` / `ORB_LINE_OFFSET`、`InlineLookup.tsx` 的 `REVEAL_START_RADIUS`（展开起始半径 = 圆盘半径），并更新 `orb_origin` 的单元测试。
   - 光球的点击穿透靠 `WS_EX_LAYERED | WS_EX_TRANSPARENT`（实测 WebView2 在不设 `SetLayeredWindowAttributes` 的分层窗口里照常渲染）。**tao 在 `hide()` / `set_always_on_top()` 等调用里会按自己的标志位重写整个扩展样式**，把 `WS_EX_NOACTIVATE` 等全部抹掉——所以每次 `show_thumb` 都要重新 `apply_thumb_ex_style`，不能只在创建时设一次。
   - 修改 `InlineLookup` 卡片外框 `padding`、骨架屏高度或最小宽度时，须同时检查 `windows.rs` 中的 `min_inner_size` / `max_inner_size`、`INLINE_SKELETON_HEIGHT` / `INLINE_MIN_WIDTH` / `INLINE_MAX_WIDTH`，以及 `InlineLookup.tsx` 的 `MIN_WIDTH` / `MAX_WIDTH` / `MIN_HEIGHT` / `MAX_HEIGHT`，确保 dock 一行（模式图标 + 原文按钮 + 紧凑语种徽章 + 紧凑思考芯片 + 最多 6 个 24px 操作图标）在最小宽度（窗口 340 → 卡片约 316）下放得下、首帧定位与内容高度一致；改动 dock 内容时同步核对 `COMPACT_DOCK_WIDTH`。
6. **⚠️ 低级鼠标钩子回调必须极快**
   - `WH_MOUSE_LL` 回调里任何阻塞（Tauri 窗口查询会往返主线程、剪贴板、`SendInput`）都会拖慢全系统鼠标；超过 `LowLevelHooksTimeout` 后 Windows 会**静默摘掉钩子**，表现为"用着用着光球不出了"。新增逻辑一律放到 `mouse_hook.rs` 的 worker 线程。
   - `mouce` 的 `Drop` 不会卸载钩子，`bind_mouse_hook` 里用 `std::mem::forget` 让其与进程同寿，切勿重复调用。
7. **⚠️ 取词判定的已知边界**
   - 依赖"文本类光标"：极少数用系统标准箭头选文字的程序（例如在网页正文左侧空白处开始拖选）只有在松开时光标回到 I 形才会出光球；快捷键取词不受影响。
   - 兼容模式（或 UI Automation 读不到的程序）下，目标程序自己的 Ctrl+C 仍会把选中文本记入 Win+V 剪贴板历史（我们只能给"还原"那次写入打排除标记）；智能模式下支持 TextPattern 的程序（记事本、Office、浏览器等）完全不碰剪贴板。
   - 惰性光球（UIA 读不到选区的程序）只在系统 I 形光标或有文本插入符时出现：自绘 I 形光标、又不支持 TextPattern 的冷门程序拖选后不会出光球，用快捷键取词。
   - 三击：部分编辑器（Win11 记事本）第三击时光标已不是 I 形，所以文本光标判定按"整个连击序列"算（Phase C 修复）。改动光标判定时别把它退回到逐击判断。
   - 黑名单按**按下点下方窗口**的进程判定（不是前台窗口）：跨程序拖选以起点为准。宿主窗口与内嵌子窗口的进程都会被检查，屏蔽宿主（如 wps.exe）会连带屏蔽它里面的所有组件。
   - 快捷键浮窗锚点：插入符矩形来自目标线程坐标，DPI 不感知的老程序在缩放屏上可能偏移；超出鼠标所在屏或高度超过半屏时自动退回鼠标定位。
8. **⚠️ 懒创建窗口与隐藏页面**
   - 浮窗由第一次显示创建，Rust 发出的第一条事件会在页面监听前丢失：新增"显示时才需要的状态"要么放进 `LAST_INLINE_SHOWN` 这类可补取的位置，要么让页面挂载后主动拉取。
   - 隐藏后的 WebView2 可能被挂起：需要在关闭浮窗后执行的命令（如替换），要在调用关闭**之前**发出，由 Rust 自己负责关窗。
9. **⚠️ 不要用 `GetLastInputInfo` 判断"用户在打字"**
   - 它记录的是任何输入（触控板接触、笔、注入事件、低级钩子看不到的鼠标报告），与键盘无关；光球曾因此随机秒消失。判断按键请用 `GetAsyncKeyState`，并忽略"开始观察时已按住"的键（Shift 扩选的自动重复）。
10. **⚠️ UI Automation 的坐标与 Chromium 应用**
   - 本进程是 Per-Monitor v2，UIA 的 `ElementFromPoint` / `GetBoundingRectangles` 都是**物理像素**；150% 缩放屏上用逻辑坐标去查会查到别处（用 PowerShell 的 `System.Windows.Automation` 排查时同样要换算）。
   - Chromium / Electron 程序（Antigravity、VS Code、浏览器）在第一次被 UIA 查询时才开始构建无障碍树，最初几次 `ElementFromPoint` 可能只返回整块 Group；所以避让在出光球后还会再查三次，最后一次在约 1.25s。网页里的按钮只有写成 `<button>` 或 `role=button` 才会被识别为 Button。
11. **⚠️ 注入式工具会弄崩 WebView2**
   - RivaTuner Statistics Server / MSI Afterburner、部分录屏或游戏覆盖层会把 DLL 注入所有进程，可能让 msedgewebview2.exe 崩溃。应用会自动重启自愈（见上文），但根治要在 RTSS 里为 `msedgewebview2.exe` 建配置并把 Application detection level 设为 None。本机已建好：`D:\MSI Afterburner\RivaTuner Statistics Server\Profiles\msedgewebview2.exe.cfg`（`[Hooking] EnableHooking=0`、各 `Hook*=0`，与 RTSS 界面里选 None 写出的文件相同）。RTSSHooks64.dll 仍会经全局钩子载入浏览器进程，这是正常的，配置让它不再挂钩；RTSS 开机自启时读取配置。排查时先看 `EBWebView\Crashpad\reports` 有没有 `.dmp`、`watson_metadata` 里的 `ModuleName`。
12. **⚠️ 调试 release 构建**
   - release 版没有控制台也没有 devtools，`println!` 无处可看。临时排查可以让 `fetch.rs::log_perf_line` 追加写入 `%TEMP%` 下的日志文件、前端用 `commands.logPerfLine()` 打点；**排查完必须删掉**再提交。
13. **⚠️ 勿提交任何用户密钥**
   - 用户配置在 `%APPDATA%` 下，不进入本仓库；调试日志中打印配置时务必对 API Key 脱敏。
14. **⚠️ WebView2 运行时会在程序运行时被更新**
   - Edge 更新服务随时可能装上新版本；旧版只要还有进程在用就会保留。实测 2026-12-16：程序 17:58 以 158 启动，18:52 系统装了 159，之后第一次弹浮窗时建窗失败，报 `0x80010108` 并误报「WebView2 缺失或损坏」。
   - 排查时对比三处版本：数据目录里的 `EBWebView\Last Version`（程序启动时用的版本）、注册表 `HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` 的 `pv`（当前版本）、`C:\Program Files (x86)\Microsoft\EdgeWebView\Application` 下各版本目录的创建时间。
   - 复现方法：用环境变量 `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` 指定旧版目录开第一个窗口，清掉变量后在同一个数据目录再开一个。

---

## 8. 阶段与完成状态

按时间顺序：

| 提交 | 日期 | 内容 |
| :--- | :--- | :--- |
| `f257242` | 12-11 | **基线**：极简浮窗、发光取词圆球、跨窗口事件桥、关闭自动更新、二次启动调出主窗口；部署时把 exe 标为 High 完整性 |
| `185f24e` | 12-11 | 划词手势移到 worker 线程；取词时保留剪贴板；快捷键、光球、IPC 共用浮窗定位；浮窗不再闪旧结果；纯文本保留换行；词典结果有专门样式 |
| `6712d1a` | 12-12 | **Phase B**：UI Automation 智能取词（不碰剪贴板），光球放在选区末尾；浮窗随流式内容长高；语言菜单、停止、错误分类、替换原文；按模式缓存结果；展开/收起时记住位置 |
| `e8cdf44` | 12-12 | **Phase C**：超 8000 字先确认；程序黑名单；快捷键浮窗出现在选区旁；修复记事本三击；改用 Segoe UI Variable 字体 |
| `ab2c671` | 12-12 | **光球重设计**：72px 点击穿透窗口里的 32px 圆盘，悬停由 Rust 驱动；点击后浮窗从光球圆心展开 |
| `926efae` | 12-12 | 译文放在第一位；修复光球随机秒消失 |
| `0aea88e` | 12-12 | 去掉标题栏；光球的消失规则做成设置，默认只保留点别处和切前台；光球放在选中文字后，并避开别的划词工具栏 |
| `0cadc4e` | 12-12 | 控件收进一行，模式收成图标；关闭钮默认不显示；关闭时卡片收回原点；黑名单改为检查整条窗口链 |
| `6c85c9d` | 12-12 | 浮窗显示期间一直置顶，关闭动画不再被盖住；原文/思考面板有展开收起动画 |
| `8529d8d` | 12-13 | WebView2 崩溃后自动恢复（RTSS 注入导致）；开机自启不再弹窗 |
| `0d8ee6d` | 12-13 | 关闭改为从原点「吹散」；光球改成 Windows 11 原生控件风格 |
| `57fce71` | 12-13 | 浮窗跟随系统强调色；卡片任意空白处都可拖动 |
| `235e639` | 12-13 | 光球图标：A 在左下、文 在右上，加两道弧形箭头 |
| `9fe2d21` | 12-13 | 游戏和全屏程序里不出光球；新增动画速度设置（默认 1.2×） |
| `9210b35` 起 | 12-13 | 源码与安装目录合并为一个文件夹；推送到 GitHub 公开 fork；旧文档 `CUSTOM_AI_GUIDE.md` 合并进本手册 |
| `be54fdc` | 12-16 | 修复 WebView2 运行时在后台更新后弹浮窗时报错退出：所有窗口共用一个环境，建窗失败时自动重启 |

### 遗留与待验证

- 全屏不出光球（`orbOffInFullscreen`）还没在游戏里实测过。
- 完整界面和设置页仍是旧版 BaseUI 风格。统一方案见第 10 节，未实施。

---

## 9. 后续可迭代方向

- **极简浮窗体验增强**
  - 增加「划词后直接弹出极简窗（跳过光球二次点击）」开关。（应用黑名单已在 Phase C 完成。）
  - 支持用户自定义的 Action 动态同步到极简窗模式栏（目前固定展示内置 4 项：翻译 / 润色 / 总结 / 解释），或在溢出时提供下拉微菜单。
  - 增加 **一键收藏生词（★）**、**截图 OCR 入口**。（替换原文、思考抽屉已在 Phase B 完成。）
- **视觉与主题升级**
  - 支持用户可选多种精致预设主题（如 Porcelain 瓷白 / Obsidian 曜石 / Dawn 晨曦 / Windows 11 Mica 亚克力真模糊）。
  - 同步重构完整版 `TranslatorWindow` 与 `SettingsWindow` 的视觉风格，去除老旧 BaseUI 质感，与极简浮窗保持统一的设计系统——方案见第 10 节。

---

## 10. 完整界面视觉统一方案（P2-7，仅方案，未实施）

**目标**：完整翻译窗口与设置页看起来和极简浮窗是同一个产品——同样的材质、圆角、字体、强调色与动效；不改功能、不改事件契约。

**现状**：`Translator.tsx`（约 3700 行）与 `Settings.tsx` 混用 BaseUI（`baseui-sd`，22 个组件文件引用）、Styletron 与 `react-jss`；颜色来自 BaseUI 主题对象，圆角/阴影/字号各写各的。浮窗的样式值则硬编码在 `InlineLookup.tsx` 里。

**分四步，每步可单独发布、单独回退：**

1. **抽设计令牌**（无视觉变化）
   - 新建 `src/common/design/tokens.ts`：`surface`（light 瓷白 / dark 曜石两套渐变、描边、内高光）、`radius`（16 / 10 / 8 / 7.5）、`space`、`font`（与浮窗同一 Segoe UI Variable 字体栈、字号阶梯 11.5 / 12.5 / 13 / 14.5）、`accent`（#6366f1 / #a855f7 / #06b6d4、成功 #10b981、错误红）、`motion`（入场 240ms 阻尼、退场 130ms、弹簧 240–280ms）。
   - `InlineLookup.tsx` 改为引用令牌，渲染结果逐像素不变（截图对比验收）。
2. **BaseUI 主题覆盖**（全局一次到位、改动面最小）
   - 用 `createTheme` / `createDarkTheme` 的 overrides 把 BaseUI 的 `colors`（primary、background、border）、`typography` 字体族、`borders.radius*`、`animation` 时长曲线映射到令牌。按钮、输入框、Select、Checkbox 立刻跟上浮窗配色与圆角。
   - 风险：BaseUI 部分组件写死圆角；用 `overrides.Root` 局部补，不 fork 组件。
3. **完整翻译窗口外观**
   - 窗口底色用浮窗卡片的渐变与描边；顶部语言栏与模式选择改成浮窗同款"模式轨道 + 胶囊"（复用 `InlineLookup` 的 `modeTrack` / `modeIndicator` / `modeTab` 样式，抽到共享 `ModeRail` 组件）；结果区沿用浮窗的思考芯片与错误卡（`ThinkingChip`、`renderError` 抽成共享组件）。
   - 底部工具栏图标统一为浮窗的 14px 线性图标与 7.5px 胶囊按钮。
   - 不动：编辑区逻辑、快捷键、历史/生词本数据流。
4. **设置页**
   - 分组卡片 `SettingsGroup` 换成浮窗材质（16px 圆角、内高光），行高与说明文字字号对齐令牌；顶部 Tab 改为模式轨道样式；「保存」按钮用强调色实心胶囊。
   - 暗色模式逐页截图核对对比度（说明文字不低于 4.5:1）。

**验收**：每步前后在亮/暗两种主题下截取完整窗口、设置页、浮窗三处，对比圆角、字体、强调色一致；`tsc`、vitest、renderer 构建通过；浮窗截图在第 1 步前后无差异。

**估算**：第 1–2 步约半天（改动集中、可快速回退）；第 3–4 步各约 1 天，主要成本在 `Translator.tsx` 的样式拆分与暗色核对。建议先做 1–2 步看整体观感再决定 3–4 步的取舍。
