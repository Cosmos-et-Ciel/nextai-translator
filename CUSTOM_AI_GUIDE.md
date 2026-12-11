# NextAI 极简划词助手 — AI 协作与迭代开发指南

> 本文档面向后续接手或共同迭代本项目的 **AI Agent 与开发者**，完整记录基于 `nextai-translator`（v0.6.81 / Tauri v2 + React 18）的极简划词 UI 重构架构、跨窗口通信契约、设计规范、一键编译部署流程与本机 Windows 关键避坑项。

---

## 1. 项目定位与目录关系

本项目是在上游 `nextai-translator/nextai-translator` 基础上定制的 **Windows 极简划词翻译助手**：
- **默认交互**：鼠标划词弹出悬浮微光取词圆球（或按全局划词快捷键） → 在光标附近弹出高颜值透明毛玻璃极简译文卡片 → 点击窗外或 `Esc` 自动淡出收起。
- **双模式无缝切换**：极简浮窗保留显著的 **「完整界面 ↗」** 按钮（以及顶栏右上角展开图标 / 双击顶栏 / `Ctrl+Enter`），可一键展开完整的 NextAI Translator 主界面并无缝接管当前原文与译文；完整版顶栏也保留了切回极简浮窗的按钮。

### 关键路径（严禁混淆）

| 用途 | 路径 | 说明 |
| :--- | :--- | :--- |
| **重构源码仓库** | `D:\.workspace\@Tools\NextAI-Translator-Custom` | 在此修改代码与编译 |
| **编译产物** | `D:\.workspace\@Tools\NextAI-Translator-Custom\src-tauri\target\release\app.exe` | 内嵌 `dist/tauri` 前端资源 |
| **实际运行目录** | `D:\.workspace\@Tools\NextAI-Translator\app.exe` | 桌面/开始菜单快捷方式指向此处，部署时覆盖此文件 |
| **原版备份** | `D:\.workspace\@Tools\NextAI-Translator\app.exe.stock.bak` | 上游原版 v0.6.81 备份 |
| **用户配置目录** | `%APPDATA%\xyz.yetone.apps.openai-translator\config.json` | 含用户的 DeepSeek API Key 与设置；**切勿修改 `tauri.conf.json` 中的 `identifier`**，否则配置无法继承 |

---

## 2. 核心改造文件地图

截至当前版本，主要自定义改动集中在以下 8 个源码文件（其余 3 个 `src-tauri/gen/schemas/*.json` 为 Tauri 构建自动同步）：

### 前端（React 18 + TypeScript + `react-jss`）

1. **[src/common/components/InlineLookup.tsx](src/common/components/InlineLookup.tsx)**（极简浮窗核心 UI）
   - 透明外框（`.frame`, `padding: 12px`）+ 圆角 16px 磨砂玻璃卡片（`.card`），深/浅色双主题自适应。
   - 顶部 2px 流式极光进度条（`.auroraBar`），仅 `isLoading` 时流淌渐变，结束平滑淡出。
   - 顶栏滑动胶囊模式切换器（`MINIMAL_MODES`：**翻译 / 润色 / 总结 / 解释**），通过 `useLayoutEffect` 测量按钮几何位置驱动弹性滑块动画。
   - 顶栏右侧微交互控制组：**置顶固定（旋转图钉）**、**展开完整界面**、**关闭**；中间空白区带 `data-tauri-drag-region` 支持拖动与双击展开。
   - 可折叠原文预览条（`.sourceStrip`）：默认单行截断 + 语种徽章（`EN → 简中`）+ 原文 TTS 朗读，点击展开多行原文。
   - 译文内容区（`.resultArea`）：首字前展示三行斜向扫光骨架屏 + 呼吸状态点；流式时带靛蓝渐变呼吸光标；报错时展示带「重试 / 打开设置」按钮的柔和错误卡片。
   - 底部工具栏（`.footer`）：复制（带绿勾弹跳变形）、重试（360° 旋转）、译文 TTS、模型提供商标签，以及右侧 **「完整界面 ↗」** 胶囊按钮。
   - `ResizeObserver` 仅自适应窗口高度（保留用户横向拖拽调整的宽度），并自动贴合屏幕工作区防止超出任务栏或右侧边界。
   - 浮窗快捷键：`Esc` 淡出关闭、`Ctrl/Cmd+C`（无局部选区时）一键复制全文、`Alt+1~4` 切换模式、`Ctrl/Cmd+Enter` 展开完整界面。
   - 注意：保留了 `InlineLookupProps` 所有可选字段兼容性，未破坏浏览器扩展 [src/browser-extension/content_script/InlineLookupContainer.tsx](src/browser-extension/content_script/InlineLookupContainer.tsx)。

2. **[src/tauri/windows/InlineLookupWindow.tsx](src/tauri/windows/InlineLookupWindow.tsx)**（极简浮窗桌面容器）
   - 设置 `documentElement` 与 `body` 透明无滚动。
   - 挂载时立即向 `translator` 发送 `inline-lookup-ready` 解决首次懒创建窗口丢流式事件的竞态。
   - 监听 `inline-lookup-shown` 重置退场态并递增 `enterTick` 重放弹簧入场动画。
   - 监听 `onFocusChanged`：未置顶（`!pinned`）失焦 95ms 后执行 125ms 退场动画并调用 `commands.hideInlineLookupWindow()`。
   - 将模式切换、重试、打开设置、展开完整窗口桥接到 `translator` 窗口与 Rust 命令。

3. **[src/tauri/windows/ThumbWindow.tsx](src/tauri/windows/ThumbWindow.tsx)**（悬浮微光取词圆球）
   - 在 36×36 透明画布居中绘制 28×28 磨砂发光圆球（留足 4px 阴影与悬停放大空间防裁切），内置双色星芒 SVG + 呼吸光晕 + 弹簧弹出动画（监听 `thumb-shown` 每次重放）。

4. **[src/common/components/Translator.tsx](src/common/components/Translator.tsx)**（后台翻译引擎与完整版主窗）
   - 负责实际流式请求、历史记录、Action 管理与配置；向 `inline_lookup` 推送完整快照 `translated-text-chunk`。
   - 监听来自极简窗的 `inline-lookup-ready` / `inline-lookup-switch-mode` / `inline-lookup-retry` / `inline-lookup-open-settings`。
   - 在完整版顶栏（桌面端）新增一键切回极简浮窗的收起按钮。

5. **[src/common/utils.ts](src/common/utils.ts)**
   - 桌面端默认开启 `alwaysShowIcons = true`、`useCompactLookup = true`、`autoHideWindowWhenOutOfFocus = true`。

### 后端（Rust + Tauri v2）

6. **[src-tauri/src/windows.rs](src-tauri/src/windows.rs)**
   - `show_translator_window_with_selected_text_command`：当 `use_compact_lookup`（默认 `true`）且存在选中文本时，优先弹出极简窗 `inline_lookup` 并跟随鼠标。
   - `get_thumb_window` / `show_thumb` / `close_thumb`：升级为 `36x36` `.transparent(true).shadow(false)` 透明窗口，隐藏时同步 `set_webview_visibility(false)` 降闲置占用，显示时触发 `thumb-shown`。
   - `get_inline_lookup_window` / `show_inline_lookup_window` / `close_inline_lookup_window`：透明无边框无系统阴影（`inner_size(412, 192)`、`min(340, 124)`、`max(580, 560)`），按显示器 `work_area`（避开任务栏）在鼠标下方/上方智能定位，保留用户置顶态 `was_pinned`，显示时触发 `inline-lookup-shown`，隐藏时休眠 WebView2。

7. **[src-tauri/src/main.rs](src-tauri/src/main.rs)**
   - `launch_ipc_server` 与 `bind_mouse_hook` 中 `use_compact_lookup` 默认改为 `true`，并调用 `remember_active_window()`。
   - `is_click_on_thumb` 命中盒从 `20.0` 同步放大至 `36.0`。
   - `automatic_update_checks_enabled()` 固定返回 `false`，防止上游自动更新把自定义版本覆盖回原版。
   - 单实例回调（`tauri_plugin_single_instance::init`）：再次启动（桌面快捷方式 / 开始菜单）时直接 `show_translator_window(false, false, true)` 调出完整窗口，不再只弹"已在运行，请到托盘找"的通知；带 `--silently` 的重复自启动则保持静默。这样即使托盘图标丢失，用户双击快捷方式也总能找回应用。

8. **[src-tauri/tauri.conf.json](src-tauri/tauri.conf.json)**
   - 关闭 `plugins.updater.active` 与 `bundle.createUpdaterArtifacts`。

---

## 3. 跨窗口事件通信契约

**架构核心**：隐藏的 `translator` 窗口是唯一的状态源与翻译执行引擎；`inline_lookup` 与 `thumb` 是纯轻量展示与交互层。修改或新增功能时请遵守以下事件契约：

| 事件名 | 方向 | Payload / 行为 |
| :--- | :--- | :--- |
| `change-text` | Rust → 全局广播 | `string`：新选中的原文。`translator` 触发翻译，`inline_lookup` 立刻切入骨架屏。 |
| `translated-text-chunk` | `translator` → `inline_lookup` | `{ text, originalText, sourceLang, targetLang, actionMode, actionName, provider, done, isLoading, error }` |
| `inline-lookup-ready` | `inline_lookup` → `translator` | `{}`：极简窗首次挂载或重新显示时主动拉取最新快照，消除冷启动竞态。 |
| `inline-lookup-shown` | Rust → `inline_lookup` | `()`：触发前端重放弹簧入场动画。 |
| `inline-lookup-switch-mode` | `inline_lookup` → `translator` | `{ mode: 'translate' \| 'polishing' \| 'summarize' \| 'analyze' }`：切换 Action 并立即重新流式生成。 |
| `inline-lookup-retry` | `inline_lookup` → `translator` | `{}`：调用 `forceTranslate()` 绕过缓存重新生成。 |
| `inline-lookup-open-settings` | `inline_lookup` → `translator` | `{}`：打开完整窗口并直接切到设置页，同时收起极简窗。 |
| `thumb-shown` | Rust → `thumb` | `()`：触发取词圆球重放弹性入场动画。 |

> **提示**：新增前端与后台之间的轻量交互，优先走 `emitTo` / `listen` 事件，无需改动 `tauri-specta` 命令表；若确实要新增 `#[tauri::command]`，记得跑一次 debug 构建以更新 `src/tauri/bindings.ts`。

---

## 4. 视觉与动效设计规范

后续迭代 UI 请尽量延续以下视觉语言，保持整体协调：

- **材质与层次**
  - **Light**：暖瓷白渐变 `rgba(255,255,255,0.975) → rgba(249,250,253,0.97)`，外描边 `rgba(15,23,42,0.085)`，顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.95)`。
  - **Dark**：深曜石渐变 `rgba(26,27,34,0.97) → rgba(19,20,26,0.97)`，外描边 `rgba(255,255,255,0.10)`，顶部内高光 `inset 0 1px 0 rgba(255,255,255,0.08)`。
  - **强调色**：靛蓝—紫—青流光（`#6366f1` / `#a855f7` / `#06b6d4`），成功反馈使用翠绿（`#10b981` / `#6ee7b7`）。
- **圆角与间距**
  - 外层阴影缓冲 `12px`，卡片主圆角 `16px`，模式轨道 `10px`，内部胶囊/按钮 `7.5px ~ 8px`。
- **动效曲线**
  - 窗口入场：`240ms cubic-bezier(0.16, 1, 0.3, 1)`（丝滑减速阻尼）
  - 窗口退场：`130ms cubic-bezier(0.4, 0, 1, 1)`（利落收起）
  - 弹簧交互（滑块、图钉、光球、复制变形）：`240ms~280ms cubic-bezier(0.34, 1.56, 0.64, 1)`（轻微过冲回弹）

---

## 5. 本机编译与一键部署流程

本机已安装全部编译依赖：`Node.js 26`、`pnpm 9.1.3`、`Rust 1.100 (x86_64-pc-windows-msvc)`、`Visual Studio 2022 Build Tools (VCTools)`、`WebView2 Runtime`。

### 快速增量编译与部署（PowerShell 5.1）

```powershell
# 1. 类型检查 + 构建前端 (约 10~15 秒)
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;" + $env:PATH
Set-Location "D:\.workspace\@Tools\NextAI-Translator-Custom"
& "$env:APPDATA\npm\pnpm.cmd" exec tsc --noEmit
if ($LASTEXITCODE -ne 0) { exit 1 }
& "$env:APPDATA\npm\pnpm.cmd" build-tauri-renderer
if ($LASTEXITCODE -ne 0) { exit 1 }

# 2. 增量编译 Rust Release (仅改前端时约 10~20 秒，改 Rust 时约 15~40 秒)
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
$cargoBin = "$env:USERPROFILE\.cargo\bin"
cmd.exe /c "call `"$vcvars`" && set PATH=$cargoBin;%PATH% && cd /d `"D:\.workspace\@Tools\NextAI-Translator-Custom\src-tauri`" && cargo build --release"
if ($LASTEXITCODE -ne 0) { exit 1 }

# 3. 停止旧进程 -> 覆盖部署 -> 强制修复完整性级别
$destDir = "D:\.workspace\@Tools\NextAI-Translator"
$destExe = "$destDir\app.exe"
Get-Process | Where-Object { $_.Path -eq $destExe } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600
Copy-Item "D:\.workspace\@Tools\NextAI-Translator-Custom\src-tauri\target\release\app.exe" $destExe -Force
icacls $destDir /setintegritylevel "(OI)(CI)H" | Out-Null
icacls $destExe /setintegritylevel "H" | Out-Null
```

> **仅调前端样式时的极速预览**：也可在本地真实桌面终端跑 `pnpm dev-tauri` 享受 Vite HMR 毫秒级热更新，确认满意后再执行上方 Release 构建部署。

---

## 6. 本机关键避坑清单（必读！）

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
   - 进程实际完整性 = min(父进程级别, exe 标签级别)，所以标 `H` 只是去掉上限：在开启 UAC 的机器上由资源管理器（Medium）启动仍是 Medium，不会提权。
   - 自检命令：`icacls D:\.workspace\@Tools\NextAI-Translator\app.exe | Select-String Mandatory` 应显示 `High Mandatory Level`；托盘图标首次注册成功后，`HKCU:\Control Panel\NotifyIconSettings` 下会出现 `ExecutablePath` 指向该 exe 的条目。
3. **⚠️ 严禁从 AI 隔离终端直接拉起桌面 GUI**
   - AI 的命令执行环境位于独立的隐藏桌面（`exebox-...`）。从终端启动的 `app.exe` 会跑在隐藏桌面上，用户在真实桌面看不到窗口和托盘，而且因为 `tauri-plugin-single-instance` 单实例锁会阻止用户在真实桌面启动。
   - 部署完毕后应确认后台无隐藏 `app.exe` 进程，**请用户自己双击桌面快捷方式或 `app.exe` 启动**。
   - 若 AI 具备 computer use（桌面操控）能力，可用其 `open_application("NextAI Translator")` 在**真实桌面**启动并自行实测（托盘图标、记事本划词出光球、点光球弹出译文）；结束旧进程需先征得用户同意。
4. **⚠️ 透明无边框窗口尺寸同步**
   - 修改 `ThumbWindow` 圆球大小时，须同时更新 `windows.rs` 中的 `inner_size` / `set_size` 与 `main.rs` 中的 `is_click_on_thumb` 命中盒宽高。
   - 修改 `InlineLookup` 卡片外框 `padding` 或最小宽度时，须同时检查 `windows.rs` 中的 `min_inner_size` / `max_inner_size`，确保顶栏 4 个模式按钮 + 3 个操作图标不会换行拥挤。
5. **⚠️ 勿提交任何用户密钥**
   - 用户配置在 `%APPDATA%` 下，不进入本仓库；调试日志中打印配置时务必对 API Key 脱敏。

---

## 7. 后续可迭代方向建议

- **极简浮窗体验增强**
  - 增加「划词后直接弹出极简窗（跳过光球二次点击）」开关，以及应用黑名单（如游戏/全屏视频不弹）。
  - 支持用户自定义的 Action 动态同步到极简窗模式栏（目前固定展示内置 4 项：翻译 / 润色 / 总结 / 解释），或在溢出时提供下拉微菜单。
  - 增加 **一键收藏生词（★）**、**一键插入/替换原文本**（调用已有的 `insert_translation_into_previous_input`）、**截图 OCR 入口**。
  - 若开启 DeepSeek 思考模式，可增加可折叠的「思考过程」细腻抽屉，避免长思考文本挤占译文视野。
- **视觉与主题升级**
  - 支持用户可选多种精致预设主题（如 Porcelain 瓷白 / Obsidian 曜石 / Dawn 晨曦 / Windows 11 Mica 亚克力真模糊）。
  - 同步重构完整版 `TranslatorWindow` 与 `SettingsWindow` 的视觉风格，去除老旧 BaseUI 质感，与极简浮窗保持统一的设计系统。
