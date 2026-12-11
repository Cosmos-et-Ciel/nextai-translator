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

主要自定义改动集中在以下源码文件（`src-tauri/gen/schemas/*.json` 为 Tauri 构建自动同步）：

### 一次划词的完整链路（Phase A 之后）

```
左键手势 ──WH_MOUSE_LL──▶ mouse_hook.rs 钩子回调（只打时间戳、投递通道，绝不做慢活）
                              │
                              ▼  selection-hook-worker 线程
          手势判定：拖选(≥10px 且 ≥120ms) / 双击·三击(系统双击时间与范围)
          资格过滤：非本进程窗口、WM_NCHITTEST=HTCLIENT、非独占全屏/演示、文本类光标、前台非本进程
                              │  延迟 40ms(拖选) / ≤220ms(多击，等可能的下一击)
                              ▼
          selection.rs::read_selected_text()  ← 快照剪贴板 → Ctrl+C → 读文本 → 原样还原
                              │  非空
                              ▼
          show_orb()：光球出现在松开点 +10px；4s 无悬停 / 打字 / 滚轮 / 远离 120px / 切前台 → thumb-hide 淡出
                              │  点击光球（钩子按光球矩形命中，不依赖 WebView 点击）
                              ▼
          windows::open_lookup_with_text(text, LookupAnchor)
              → utils::send_text(text)  先发 change-text（浮窗立刻切骨架）
              → place_inline_lookup_window()  目标显示器 DPI + 骨架高度定位，SetWindowPos 原子落位
              → show + inline-lookup-shown { showSeq, placement }
```

快捷键取词（`show_translator_window_with_selected_text_command`）与本地 IPC（`launch_ipc_server`）走同一个 `open_compact_lookup`，只是没有光球锚点，改以鼠标位置 ±14 逻辑像素作为避让行。

### 前端（React 18 + TypeScript + `react-jss`）

1. **[src/common/components/InlineLookup.tsx](src/common/components/InlineLookup.tsx)**（极简浮窗核心 UI）
   - 透明外框（`.frame`, `padding: 12px`）+ 圆角 16px 磨砂玻璃卡片（`.card`），深/浅色双主题自适应。
   - 顶部 2px 流式极光进度条（`.auroraBar`），仅 `isLoading` 时流淌渐变，结束平滑淡出。
   - 顶栏滑动胶囊模式切换器（`MINIMAL_MODES`：**翻译 / 润色 / 总结 / 解释**），通过 `useLayoutEffect` 测量按钮几何位置驱动弹性滑块动画。
   - 顶栏右侧微交互控制组：**置顶固定（旋转图钉）**、**展开完整界面**、**关闭**；中间空白区带 `data-tauri-drag-region` 支持拖动与双击展开。
   - 可折叠原文预览条（`.sourceStrip`）：默认单行截断 + 语种徽章（`EN → 简中`）+ 原文 TTS 朗读，点击展开多行原文。
   - 译文内容区（`.resultArea`）：首字前展示三行斜向扫光骨架屏 + 呼吸状态点；流式时带靛蓝渐变呼吸光标；报错时展示带「重试 / 打开设置」按钮的柔和错误卡片。
   - **结果渲染**：只有 Action 的 `outputRenderingFormat === 'markdown'` 才走 `<Markdown>`（并补了标题、`code`/`pre` 横向滚动、表格、图片的样式）；其余一律按纯文本逐行渲染（单个换行保留、空行分段，光标跟在最后一个字后面）。词典模式（`isWordMode`）由 [inlineResultFormat.ts](src/common/components/inlineResultFormat.ts) 解析为词头 / 音标行（`[英语]·/…/`）/ 词性胶囊（`[n.]`）/ 小节标签（例句、词源、Examples…）。
   - **窗口贴合**：`ResizeObserver` → 单飞（running/queued）的 `fitOnce()`，高度随内容、宽度保留用户拖拽值（340–580），一次 `commands.setInlineLookupBounds` 原子改位置+尺寸。按 `placement` 锚定：`below` 顶边固定、内容长到放不下且上方放得下时翻到 `above`；`above` 底边固定（向上生长）。检测到窗口不在锚定位置（用户拖走了）就只做屏内钳制。`exiting` 或从未显示（`enterTick === 0`）时不贴合，避免和 Rust 的落位抢写。
   - **TTS**：两个 `SpeakerIcon` 以 `${enterTick}|原文|模式|exiting` 为 key，关闭、换词、切模式时重挂载即停止朗读。
   - 浮窗快捷键：`Esc` 淡出关闭、`Ctrl/Cmd+C`（无局部选区时）一键复制全文、`Alt+1~4` 切换模式、`Ctrl/Cmd+Enter` 展开完整界面。
   - 注意：保留了 `InlineLookupProps` 所有可选字段兼容性（新增的 `renderFormat` / `isWordMode` / `placement` 都可省略），未破坏浏览器扩展 [src/browser-extension/content_script/InlineLookupContainer.tsx](src/browser-extension/content_script/InlineLookupContainer.tsx)。

2. **[src/tauri/windows/InlineLookupWindow.tsx](src/tauri/windows/InlineLookupWindow.tsx)**（极简浮窗桌面容器）
   - 设置 `documentElement` 与 `body` 透明无滚动。
   - 挂载时立即向 `translator` 发送 `inline-lookup-ready` 解决首次懒创建窗口丢流式事件的竞态。
   - `inline-lookup-shown`：作废进行中的关闭（close token 自增）、记录 `showSeq` 与 `placement`、`exiting=false`、`enterTick+1` 重放入场。
   - `change-text`：记下 `pendingSource`，原文变了就立刻切骨架（不再改 `exiting`，卡片在显示前保持透明休眠）。
   - `translated-text-chunk` 经 [inlineSnapshot.ts](src/tauri/windows/inlineSnapshot.ts) 的 `acceptSnapshot()` 判定：`ignore`（发自新选区/新模式之前的旧快照）/ `pending`（原文对了，但 `text` 仍属上一次运行 → 保持骨架）/ `show`。从根上消除"新原文下闪一下旧译文"。
   - 关闭（失焦 95ms / Esc / 关闭钮 / `inline-lookup-dismiss`）：125ms 退场动画后调 `commands.dismissInlineLookupWindow(showSeq)`；期间若被重新显示则放弃隐藏。隐藏后 `exiting` 保持 `true`（透明休眠帧），下次 WebView2 恢复可见时首帧不会是旧卡片。
   - 将模式切换、重试、打开设置、展开完整窗口桥接到 `translator` 窗口与 Rust 命令；切模式时记 `pendingMode`（2s 兜底超时）并立刻切骨架。

3. **[src/tauri/windows/ThumbWindow.tsx](src/tauri/windows/ThumbWindow.tsx)**（悬浮微光取词圆球）
   - 在 36×36 透明画布居中绘制 28×28 磨砂发光圆球（留足 4px 阴影与悬停放大空间防裁切），内置双色星芒 SVG + 呼吸光晕 + 弹簧弹出动画（监听 `thumb-shown` 每次重放）。
   - 监听 `thumb-hide` 播放 130ms 退场（`cubic-bezier(0.4, 0, 1, 1)`，淡出并缩至 0.6），Rust 在 150ms 后真正隐藏窗口。

4. **[src/common/components/Translator.tsx](src/common/components/Translator.tsx)**（后台翻译引擎与完整版主窗）
   - 负责实际流式请求、历史记录、Action 管理与配置；向 `inline_lookup` 推送完整快照 `translated-text-chunk`。
   - 新增 `resultSourceText` / `resultMode` 状态：在 `beforeTranslate`、历史恢复、前进后退、清空时与 `translatedText` 同步更新，作为快照里的 `runText` / `runMode`，标明 `text` 属于哪一次运行。
   - 监听来自极简窗的 `inline-lookup-ready` / `inline-lookup-switch-mode` / `inline-lookup-retry` / `inline-lookup-open-settings`；打开设置时发 `inline-lookup-dismiss` 让浮窗自己走退场流程，不再直接调 `hideInlineLookupWindow`。
   - 在完整版顶栏（桌面端）新增一键切回极简浮窗的收起按钮。

5. **[src/common/utils.ts](src/common/utils.ts)**
   - 桌面端默认开启 `alwaysShowIcons = true`、`useCompactLookup = true`、`autoHideWindowWhenOutOfFocus = true`。

6. **[src/tauri/utils.ts](src/tauri/utils.ts)**
   - 全局快捷键回调经 `onPressed()` 包装，只响应 `ShortcutEvent.state === 'Pressed'`（`tauri-plugin-global-shortcut` 2.x 按下、松开各回调一次，原先一次按键会取词两次）。

7. **[src/tauri/bindings.ts](src/tauri/bindings.ts)**
   - 手工补充了 `dismissInlineLookupWindow(showSeq)` 与 `setInlineLookupBounds(x, y, width, height)`（release 构建不会重新生成 bindings；跑一次 debug 构建会以 specta 生成的版本覆盖，内容应一致）。

### 后端（Rust + Tauri v2）

8. **[src-tauri/src/mouse_hook.rs](src-tauri/src/mouse_hook.rs)**（新增：划词手势与光球生命周期）
   - 钩子回调只更新 `LAST_MOUSE_TICK`、把左键按下/松开（附 `GetCursorPos` 与时间戳）投递到通道；光球可见时才额外投递移动与滚轮。任何慢操作（Tauri 窗口查询、剪贴板）都在 `selection-hook-worker` 线程，避免超过 `LowLevelHooksTimeout` 被系统静默摘钩。
   - 资格判定见上方链路图；"文本类光标"= I 形光标或应用自绘光标（如编辑器左侧整行选择的反向箭头），系统标准箭头/手形/缩放/十字/忙碌/隐藏光标一律不触发。全屏只排除 `QUNS_RUNNING_D3D_FULL_SCREEN` 与 `QUNS_PRESENTATION_MODE`——`QUNS_BUSY` 会因副屏任意无边框全屏窗口（视频、阅读器）而成立，不能用。
   - `GESTURE` 计数让三击只读一次选区；`READING` 互斥保证同一时刻只有一个取词。
   - 光球：`show_orb` 记录命中矩形（松开点 +10 物理像素，边长 36×DPI 缩放）与前台窗口；`fade_out_orb` 发 `thumb-hide` 并在 150ms 后 `close_thumb`（`ORB_EPOCH` 防止误关新光球）；`dismiss_orb_now` 立即关闭（点击光球 / 快捷键取词时）。
   - 点击光球 → `activate_orb` 以"选区所在行"计算 `LookupAnchor { x, top: 选区行 −14, bottom: max(点击点, 选区行 +14) }`，浮窗不会盖住刚选的那行。

9. **[src-tauri/src/selection.rs](src-tauri/src/selection.rs)**（新增：保留剪贴板的取词）
   - Windows：`INPUT_LOCK` 串行化 → 快照剪贴板全部 HGLOBAL 格式 + 增强图元（跳过 GDI 句柄类与私有格式；250ms / 单格式 32MB / 总 64MB 上限，超限放弃取词而不是丢用户剪贴板）→ 记录 `GetClipboardSequenceNumber` → `SendInput` 发 Ctrl+C（先松开用户按住的修饰键，Alt/Win 按住时先发掩码键 `0xE8` 防止菜单/开始菜单弹出）→ 最多等 450ms 序号变化；**没变化就直接返回空串且完全不碰剪贴板** → 读 `CF_UNICODETEXT` → 原样写回快照并打上 `ExcludeClipboardContentFromMonitorProcessing`、`CanIncludeInClipboardHistory=0`、`CanUploadToCloudClipboard=0`。
   - 其它平台回退到 `get-selected-text` crate。

10. **[src-tauri/src/windows.rs](src-tauri/src/windows.rs)**
    - `show_translator_window_with_selected_text_command`：先 `dismiss_orb_now()`，在 `spawn_blocking` 中取词（不占 async 运行时线程），紧凑模式下走 `open_compact_lookup`。
    - `open_compact_lookup(text)` / `open_compact_lookup_at(text, anchor)` / `open_lookup_with_text(text, anchor)`：**先** `send_text` 再显示窗口；关闭紧凑模式时回退完整窗口。
    - `place_inline_lookup_window`：用鼠标所在显示器的缩放与工作区，按骨架高度 `INLINE_SKELETON_HEIGHT = 236`（逻辑像素）决定 `below` / `above`，宽度沿用用户值并钳制到 340–580，`set_window_bounds`（Windows 上 `SetWindowPos` 连调两次，跨 DPI 时钉死尺寸）。
    - `INLINE_SHOW_SEQ`：每次显示自增，随 `inline-lookup-shown` 下发。
    - 新命令 `dismiss_inline_lookup_window(show_seq)`（只在 `show_seq` 为 0 或仍是最新一次显示时隐藏）、`set_inline_lookup_bounds(x, y, width, height)`（物理像素，原子落位）。
    - `get_thumb_window` / `show_thumb` / `close_thumb`：`36x36` `.transparent(true).shadow(false)` 透明窗口，隐藏时同步 `set_webview_visibility(false)` 降闲置占用，显示时触发 `thumb-shown`。
    - `get_inline_lookup_window`：透明无边框无系统阴影（`inner_size(412, 192)`、`min(340, 124)`、`max(580, 560)`）。

11. **[src-tauri/src/main.rs](src-tauri/src/main.rs)**
    - 旧的 `bind_mouse_hook` 及 `SELECTED_TEXT` / `PREVIOUS_*` / `RELEASE_THREAD_ID` 全部移除，改为 `mouse_hook::bind_mouse_hook()`；`is_click_on_thumb` 不再存在（命中由 `mouse_hook.rs` 的光球矩形负责）。
    - `launch_ipc_server` 紧凑模式改走 `windows::open_compact_lookup`。
    - `automatic_update_checks_enabled()` 固定返回 `false`，防止上游自动更新把自定义版本覆盖回原版。
    - 单实例回调（`tauri_plugin_single_instance::init`）：再次启动（桌面快捷方式 / 开始菜单）时直接 `show_translator_window(false, false, true)` 调出完整窗口，不再只弹"已在运行，请到托盘找"的通知；带 `--silently` 的重复自启动则保持静默。这样即使托盘图标丢失，用户双击快捷方式也总能找回应用。

12. **[src-tauri/Cargo.toml](src-tauri/Cargo.toml)**
    - `windows` crate 新增特性：`Win32_System_DataExchange`、`Win32_System_Memory`、`Win32_System_SystemInformation`、`Win32_UI_Input_KeyboardAndMouse`、`Win32_UI_Shell`、`Win32_UI_HiDpi`、`Win32_Graphics_Gdi`。

13. **[src-tauri/tauri.conf.json](src-tauri/tauri.conf.json)**
    - 关闭 `plugins.updater.active` 与 `bundle.createUpdaterArtifacts`。

---

## 3. 跨窗口事件通信契约

**架构核心**：隐藏的 `translator` 窗口是唯一的状态源与翻译执行引擎；`inline_lookup` 与 `thumb` 是纯轻量展示与交互层。修改或新增功能时请遵守以下事件契约：

| 事件名 | 方向 | Payload / 行为 |
| :--- | :--- | :--- |
| `change-text` | Rust → 全局广播 | `string`：新选中的原文。**总在窗口显示之前发出**。`translator` 触发翻译，`inline_lookup` 记 `pendingSource` 并立刻切入骨架屏。 |
| `translated-text-chunk` | `translator` → `inline_lookup` | `{ text, originalText, sourceLang, targetLang, actionMode, actionName, provider, done, isLoading, error, runText, runMode?, renderFormat?, isWordMode }`。`runText` / `runMode` 是 `text` 所属那次运行的原文与模式（与 `originalText` / `actionMode` 不一致 = 新运行尚未开始，浮窗保持骨架）；`renderFormat` 为当前 Action 的 `outputRenderingFormat`；`isWordMode` 为词典模式。 |
| `inline-lookup-ready` | `inline_lookup` → `translator` | `{}`：极简窗首次挂载或重新显示时主动拉取最新快照，消除冷启动竞态。 |
| `inline-lookup-shown` | Rust → `inline_lookup` | `{ showSeq: number, placement: { placement: 'below' \| 'above', anchorX, anchorTop, anchorBottom, gap, workX, workY, workWidth, workHeight, scale } \| null }`（物理像素）。`placement` 为 `null` 表示沿用原位置（已置顶的浮窗再次显示）。前端据此作废进行中的关闭、重放入场、锚定生长方向。 |
| `inline-lookup-dismiss` | `translator` → `inline_lookup` | `{}`：请浮窗走正常退场流程（动画 → `dismissInlineLookupWindow`）。打开设置页时使用。 |
| `inline-lookup-switch-mode` | `inline_lookup` → `translator` | `{ mode: 'translate' \| 'polishing' \| 'summarize' \| 'analyze' }`：切换 Action 并立即重新流式生成。 |
| `inline-lookup-retry` | `inline_lookup` → `translator` | `{}`：调用 `forceTranslate()` 绕过缓存重新生成。 |
| `inline-lookup-open-settings` | `inline_lookup` → `translator` | `{}`：打开完整窗口并直接切到设置页，同时通过 `inline-lookup-dismiss` 收起极简窗。 |
| `thumb-shown` | Rust → `thumb` | `()`：触发取词圆球重放弹性入场动画（同时清除退场态）。 |
| `thumb-hide` | Rust → `thumb` | `()`：播放 130ms 退场动画；Rust 150ms 后隐藏窗口。 |

**相关命令**（`src/tauri/bindings.ts` → Rust）：

| 命令 | 说明 |
| :--- | :--- |
| `dismissInlineLookupWindow(showSeq)` | 浮窗退场动画结束后调用；只有 `showSeq` 仍是最新一次显示（或为 0）才隐藏，防止"关闭途中被新划词重新打开"后又被旧关闭隐藏。 |
| `setInlineLookupBounds(x, y, width, height)` | 物理像素，一次 `SetWindowPos` 同时改位置与尺寸。浮窗贴合内容时只用它，不要再分开调 `setSize` / `setPosition`。 |
| `hideInlineLookupWindow()` | 无条件立即隐藏（保留给其它调用方；浮窗自身不再使用）。 |

> **提示**：新增前端与后台之间的轻量交互，优先走 `emitTo` / `listen` 事件，无需改动 `tauri-specta` 命令表；若确实要新增 `#[tauri::command]`，记得跑一次 debug 构建以更新 `src/tauri/bindings.ts`，或像 Phase A 一样按现有格式手工补上并在 `main.rs` 的 `collect_commands!` 中注册。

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
   - 修改 `ThumbWindow` 圆球大小时，须同时更新 `windows.rs` 中的 `inner_size` / `set_size` 与 `mouse_hook.rs` 中的 `ORB_LOGICAL_SIZE` / `ORB_OFFSET`（光球命中矩形）。
   - 修改 `InlineLookup` 卡片外框 `padding`、骨架屏高度或最小宽度时，须同时检查 `windows.rs` 中的 `min_inner_size` / `max_inner_size`、`INLINE_SKELETON_HEIGHT` / `INLINE_MIN_WIDTH` / `INLINE_MAX_WIDTH`，以及 `InlineLookup.tsx` 的 `MIN_WIDTH` / `MAX_WIDTH` / `MIN_HEIGHT` / `MAX_HEIGHT`，确保顶栏 4 个模式按钮 + 3 个操作图标不会换行拥挤、首帧定位与内容高度一致。
5. **⚠️ 低级鼠标钩子回调必须极快**
   - `WH_MOUSE_LL` 回调里任何阻塞（Tauri 窗口查询会往返主线程、剪贴板、`SendInput`）都会拖慢全系统鼠标；超过 `LowLevelHooksTimeout` 后 Windows 会**静默摘掉钩子**，表现为"用着用着光球不出了"。新增逻辑一律放到 `mouse_hook.rs` 的 worker 线程。
   - `mouce` 的 `Drop` 不会卸载钩子，`bind_mouse_hook` 里用 `std::mem::forget` 让其与进程同寿，切勿重复调用。
6. **⚠️ 取词判定的已知边界**
   - 依赖"文本类光标"：极少数用系统标准箭头选文字的程序（例如在网页正文左侧空白处开始拖选）只有在松开时光标回到 I 形才会出光球；快捷键取词不受影响。
   - 目标程序自己的 Ctrl+C 仍会把选中文本记入 Win+V 剪贴板历史（我们只能给"还原"那次写入打排除标记）；彻底避免需改用 UI Automation 取词（列入 P1）。
7. **⚠️ 勿提交任何用户密钥**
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
