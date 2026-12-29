# NextAI 极简划词助手 · 项目手册

> 这是本项目唯一的项目文档。接手的 AI 与开发者先读这份，每轮改动做完后同步更新它。
>
> 想马上动手：先看第 1 节（产品规则）、第 3 节（流程）、第 7 节（避坑），其余当参考查。

---

## 0. 当前交付

- **代码**
  - 分支 `main`，每轮都推送到 GitHub 公开仓库 [Cosmos-et-Ciel/nextai-translator](https://github.com/Cosmos-et-Ciel/nextai-translator)。
  - 基于上游 `nextai-translator/nextai-translator`（Tauri v2 + React 18），2026-12-25 已合并到上游最新。只维护 Windows 桌面端。
- **已部署**：`app\app.exe` 是 `7e4ac0b` 的构建（「关于」页会显示提交号）。
- **最近一次真实桌面验收**（2026-12-25，在这一轮的几个构建上分别测过）
  - 光球：句末、单词后都能出；点一下约 0.3 秒出第一个字。
  - 浮窗：上下两侧、固定后原地换文字、拖动、改宽度、复制、替换原文、切模式、换语言、展开和收回。
  - 向上长的浮窗逐帧量过：入场动画之后的一千多帧里，底部一行的位置没有变过。
  - 完整窗口：粘贴即译、贴图识字、历史、生词本、最大化分栏、朗读、在自己窗口里划词。
  - 设置：改了即时生效（主题、Mica、任务栏图标、快捷键）、测试连接。
  - 启动后键盘一直留在原文框；带 Alt 的快捷键不会打开别的程序的菜单。
  - 空闲时整个程序约占单核 1%。

---

## 1. 产品目标与已确认的决定

### 要做成什么

Windows 上的极简划词翻译：
1. 选中文字后，旁边出现一个小光球。
2. 点光球，在文字旁展开一张译文卡片。
3. 点卡片外面或按 `Esc` 收起。

需要更多功能时，卡片可一键展开成完整窗口，并带上当前的原文和结果。完整窗口的顶栏也能切回卡片。

设计原则是**克制与精致并重**：
- 视觉跟 Windows 11 原生控件走。
- 动效有来有回。
- 默认只开必要的功能，其余做成设置。

### 用户确认过的规则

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
- **布局**：没有标题栏，译文就是第一行。所有控件收在底部一行。
- **关闭按钮**默认不显示，点外面就关。设置里可以打开；窗口固定时总会显示。
- **拖动**：卡片上任何空白处都能拖动；按在文字上仍是选字。
- **原文和思考过程**默认收起，点了才展开，窗口不会随思考过程忽长忽短。
- **长文本**：超过 8000 字的原文先请用户确认，再发请求。
- **配色**跟随 Windows 系统强调色；换了强调色不用重启。

**动效**
- 浮窗从光球圆心展开；关闭时从同一个点出发、沿同一方向「吹散」。
- 动画速度默认 1.2×，设置里可选 0.8×、1×、1.2×、1.5×、2×。

**取词与其他行为**
- **取词方式**：默认「智能」，用 UI Automation 读选区，不碰剪贴板；「兼容」是复制选区，用完把剪贴板原样还原。
- **自动更新**已关闭，免得上游更新把定制版覆盖回原版。
- **启动**：再次双击快捷方式会调出完整窗口；开机自启时保持静默。

### 2026-12-25 重构时定下的规则

这一轮用户让 AI 自由发挥，下面这些是 AI 定的，用户还没逐条确认。用户说要改就改。

- **先快译，再精修**：开着思考时，先用不思考的方式给出译文，再让思考模型检查一遍。
  - 改动不大就直接换上并标出改了哪里。
  - 读起来像另一段文字，或者草稿已经被复制走，就只提示「有另一版」，由用户决定要不要换。
  - 开关在「模型 › 先出快译，再精修」。
- **语言选择跟着文字走**：浮窗里临时选的目标语言只对这段文字有效，固定住的浮窗除外。完整窗口里选的会一直沿用，遇到已经是那种语言的文字时才让开。
- **浮窗不动完整窗口**：划词翻译不再改写完整窗口里正在编辑的文字。
- **浮窗的位置和大小**
  - 优先放在选区下方；下方不够读时，放到更宽敞的一侧。一次显示内不换边。
  - 宽 340–760，默认 420，记住用户拖过的宽度。
  - 高度跟着内容走，最多占屏幕工作区的四分之三。
- **完整窗口**
  - 历史和生词本在窗口里直接切换，不另开窗口。
  - 够宽（≥ 820）时左右分栏。
  - 空着时粘贴即翻译；图片可以粘贴、拖入或挑选，用 Windows 自带的 OCR 识字。
- **设置改了就存**：没有保存按钮。只放真正起作用的开关。
- **统计默认关**：Aptabase、Sentry、Google Analytics 都发给原项目作者，与本 fork 无关。只有「关于」页的开关能打开它们。
- **托盘用中文**，没有检查更新、隐藏、固定这几项（更新会把原版装回来）。
- **桌面端界面只有中文**，不再走 i18n。浏览器扩展仍用上游的界面。

---

## 2. 目录、远端与协作约定

### 关键路径（严禁混淆）

| 用途 | 路径 | 说明 |
| :--- | :--- | :--- |
| **源码仓库（总目录）** | `D:\.workspace\@Tools\NextAI-Translator` | 在此修改代码与编译 |
| **编译产物** | `src-tauri\target\release\app.exe` | 内嵌 `dist/tauri` 前端资源 |
| **实际运行目录** | `app\app.exe` | 仓库根下的 `app\`（`.gitignore` 忽略），是原版安装目录搬进来的，含 `uninstall.exe`。桌面和开始菜单快捷方式、开机自启（`HKCU\...\Run` 的 `NextAI Translator`，带 `--silently`）、「已安装的应用」卸载信息、`HKCU\Software\yetone\NextAI Translator` 都指向这里。部署时覆盖此文件 |
| **原版备份** | `app\app.exe.stock.bak` | 上游原版 v0.6.81 |
| **用户配置** | `%APPDATA%\xyz.yetone.apps.openai-translator\config.json` | 含用户的 API Key |
| **历史、生词本、动作** | WebView2 数据目录里的 IndexedDB `openai-translator` | 所有窗口共用 |

### Git 与 GitHub

- **远端**
  - `origin` 是自己的公开 fork `Cosmos-et-Ciel/nextai-translator`。
  - `upstream` 是上游 `nextai-translator/nextai-translator`。
  - 只有一个分支 `main`，放的是我们自己的版本，也是 fork 的默认分支。2026-12-29 之前叫 `custom/minimal-ui`，已合并并删除。
  - 上游的 `main` 只通过 `upstream/main` 看，不要在 GitHub 上对 fork 点「Sync fork」里的丢弃提交，那会用上游覆盖我们的版本。
  - GitHub 账号原名 AwesomeCiel，已改名为 Cosmos-et-Ciel，不要再写旧名。
- **每轮做完都推送到 GitHub**：`git push origin main`。这是用户在 2026-12-13 定的。
- **提交身份**用仓库本地配置：`eliaschen2001v1` / `112267483+Cosmos-et-Ciel@users.noreply.github.com`。这是公开仓库，不要用个人邮箱提交。
- **提交信息**用英文，以 `feat:` / `fix:` / `docs:` / `chore:` 开头，正文说清改了什么、为什么。

### 必须遵守

- **切勿修改 `src-tauri/tauri.conf.json` 的 `identifier`**，否则用户的配置和历史都接不上。
- **不要对仓库执行 `git clean -fdx`**，会连 `app\` 一起删掉。
- **不要提交任何用户密钥**；调试日志里打印配置时，对 API Key 脱敏。
- **不要从 AI 的隔离终端拉起桌面 GUI**（原因见避坑清单）。结束用户正在运行的进程前，先征得同意。
- **用 computer use 操控鼠标前先问一声**：用户可能正在玩游戏。
- **语言**：与用户沟通用中文；代码、注释和提交信息用英文。
- **不要修改 `D:\.workspace` 自身的权限。**
- **只动这一个项目**：`D:\.workspace` 下的其他应用（Linger、MangaMax、Liber、Bing 等）各有各的会话在做。需要改到它们时先告诉用户，不要自己去提交、合并或删分支。用户在 2026-12-29 定的。

---

## 3. 每轮开发与交付流程

每轮改动按下面的顺序做完，缺一步都不算完成：

1. **在调试页里改和看**（见下）。界面改动先在这里把亮色、暗色和各种状态看一遍。
2. **检查**
   - `pnpm.cmd exec tsc --noEmit`
   - `pnpm.cmd exec vitest run`
   - 改了 Rust 再跑 `cargo test --release`。`ocr::tests::english_first_engine_list_still_reads_chinese` 在本机一定失败：它需要英文 OCR 语言包，本机只装了中文。
3. **提交代码**。要在正式构建之前提交，「关于」页显示的提交号才对得上。
4. **前端构建**：`pnpm.cmd build-tauri-renderer`。
5. **Release 编译**：`cargo build --release`，需要先载入 VS 的 `vcvars64.bat`。
6. **部署**：停掉旧进程，覆盖 `app\app.exe`，给目录和 exe 设 **High** 完整性标签。
7. **在真实桌面验收**（computer use，先征得同意）
   - 至少验：记事本划词出光球、点光球弹出浮窗、点外面收起。
   - 再验本轮改动相关的项。
8. **更新本手册**：架构、契约、设置项、踩到的坑，以及第 0 节和第 8 节。
9. **推送到 GitHub。**
10. **提醒用户**双击桌面快捷方式启动、验收。

### 调试页

不用编译 Rust，就能在浏览器里跑所有窗口：

```powershell
pnpm.cmd dev-tauri-renderer --host 127.0.0.1
```

打开 <http://127.0.0.1:3333/>。页面上是一块假桌面：选中文字会出光球，点光球弹出真正的浮窗页面，右侧面板可以切主题、调思考时长和出字速度、制造各种故障（401、402、429、500、断网、内容过滤、超长截断）。

- 每个窗口是 `src/tauri/index.html?preview=<窗口名>`，跑的是正式代码，只有 Tauri 运行时是假的。
- `src/tauri/preview/host.ts` 模拟 Rust 端：窗口位置、事件、命令。**改了 Rust 的摆放规则、事件或命令，要同步改这里。**
- 控制台里有 `previewHost`（配置、模型、窗口）和 `previewRequests`（发出过的请求），方便写 Playwright 脚本自动点。
- 只在开发服务器里存在，不会进正式包。

### 编译与部署命令

本机已安装全部编译依赖：Node.js 26、pnpm 9.1.3、Rust 1.100（`x86_64-pc-windows-msvc`）、Visual Studio 2022 Build Tools、WebView2 Runtime。

```powershell
# 1. 检查 + 构建前端
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;" + $env:PATH
Set-Location "D:\.workspace\@Tools\NextAI-Translator"
& "$env:APPDATA\npm\pnpm.cmd" exec tsc --noEmit
if ($LASTEXITCODE -ne 0) { exit 1 }
& "$env:APPDATA\npm\pnpm.cmd" build-tauri-renderer
if ($LASTEXITCODE -ne 0) { exit 1 }

# 2. 编译 Rust Release（增量约 1 分钟）。vcvars 必须最后改 PATH，见避坑 15
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
$vcvars = Join-Path $vsPath "VC\Auxiliary\Build\vcvars64.bat"
$env:PATH = "$env:USERPROFILE\.cargo\bin;" + $env:PATH
cmd.exe /c "call `"$vcvars`" && cd /d `"D:\.workspace\@Tools\NextAI-Translator\src-tauri`" && cargo build --release"
if ($LASTEXITCODE -ne 0) { exit 1 }

# 3. 停止旧进程 -> 覆盖部署 -> 修复完整性级别
$destDir = "D:\.workspace\@Tools\NextAI-Translator\app"
$destExe = "$destDir\app.exe"
Get-Process | Where-Object { $_.Path -eq $destExe } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600
Copy-Item "D:\.workspace\@Tools\NextAI-Translator\src-tauri\target\release\app.exe" $destExe -Force
icacls $destDir /setintegritylevel "(OI)(CI)H" | Out-Null
icacls $destExe /setintegritylevel "H" | Out-Null
```

---

## 4. 架构与文件地图

### 全貌

四个主要窗口，各干各的，靠少量事件配合：

| 窗口 | 页面 | 职责 |
| :--- | :--- | :--- |
| `thumb` | `windows/ThumbWindow.tsx` | 光球。只管画，状态全由 Rust 的事件驱动 |
| `inline_lookup` | `windows/InlineLookupWindow.tsx` | 浮窗。自己发请求、自己出译文 |
| `translator` | `windows/TranslatorWindow.tsx` | 完整窗口。另有一份自己的翻译会话；全局快捷键和 WebDAV 定时同步也住在这里 |
| `settings` | `windows/SettingsWindow.tsx` | 设置 |

- **浮窗和完整窗口各有一个 `LookupSession`，互不影响。** 展开和收回时，把整份 `LookupState`（一个普通 JSON 对象）交给对方接着用，正在进行的请求由接手的一方重发。
- **Rust 一次显示只发一个事件**：`inline-lookup-shown` 里同时带着位置、尺寸和原文，不再有「先发文字、再发窗口」的时序问题。
- 截图、写作指示、更新、动作管理、旧历史窗口都沿用上游。

### 一次划词的完整链路

```
左键手势 ──WH_MOUSE_LL──▶ mouse_hook.rs 钩子回调（只打时间戳、投递通道，绝不做慢活）
        ▼  selection-hook-worker 线程
手势判定：拖选(≥10px 且 ≥120ms) / 双击·三击(系统双击时间与范围)
资格过滤：非本进程窗口、点在客户区、非独占全屏/演示、光标没被窗口关住、
          不是铺满整屏的窗口（orbOffInFullscreen）、文本类光标、不在黑名单
        │  延迟 40ms(拖选) / ≤220ms(多击，等可能的下一击)
        ▼
取词：smart → UI Automation 读选区：Text 出光球；Empty/密码框 不出；
              Unknown → 有 I 形光标或插入符时出"惰性光球"（点击时才复制）
      compat → 快照剪贴板 → Ctrl+C → 读 → 原样还原（控制台和资源管理器里不发 Ctrl+C）
        ▼
show_orb()：放在选区末尾，避开别的工具栏；同时 warm_up_connection() 预热到服务商的连接
        │  点击光球（钩子按圆形命中区判定；光球窗口从不抢焦点）
        ▼
activate_orb() → open_lookup_with_text(text, LookupAnchor{ x, top, bottom, origin: 光球圆心 })
  → place_inline_lookup_window()  选边、定位、定下这次最多能长多高
  → show + bring_to_front + inline-lookup-shown
        ▼
浮窗页面：LookupSession.open(text) 立刻发请求，同时卡片从光球圆心展开
```

从点击到出第一个字，实测约 0.3 秒，其中大部分是服务商的首字时间。

快捷键取词（`show_translator_window_with_selected_text_command`）和本地 IPC 走同一个 `open_compact_lookup_at`。快捷键取词用 `selection_anchor()` 找选区位置，找不到再用插入符，最后才是鼠标。用户主动按了快捷键，所以 UI Automation 读不到时一律回退复制。

### 翻译引擎：`src/common/lookup/`

不含界面，桌面浮窗、完整窗口、浏览器扩展共用。

- **`session.ts`**：`LookupSession`，一个可订阅的状态机（配合 `useSyncExternalStore`）。
  - 动作：`open` `clear` `setMode` `setTargetLang` `setSourceLang` `swap` `explain` `retry` `confirmLong` `refresh` `stop` `cancelRetry` `showVersion` `markUsed` `toggleCollected` `close` `restore` `takeOver`。
  - `LookupState.view`：换了文字、模式、语言就是新的一次，重试不算。界面用它决定要不要重放动画。
  - 依赖从 `deps.ts` 注入（设置、历史、生词本、翻译函数），单元测试里换成假的。
- **`direction.ts`**：原文是什么语言、该翻成什么。`quickDetectLang` 能从字形判断的立刻得出；其余问检测服务，最多等 400ms。
- **`results.ts`**：结果缓存 48 条，按 原文 + 模式 + 目标语言 + 选中的词 区分。
- **`versions.ts`**：精修结果该直接换上、只提示、还是算没改；以及标出改动的位置。
- **`entry.ts`**：把模型写的词典条目收拾干净（多余的尖括号、重复的原形）。
- **`errors.ts`**：把错误分成 没有密钥 / 余额不足 / 限流 / 断网 / 服务端 / 其他，每类给不同的说法和按钮。
- **`longText.ts`** 8000 字的门槛；**`renderFormat.ts`** 是否按 Markdown 显示；**`history.ts`** 写历史。

### 译文卡片：`src/common/lookup/card/`

- **`LookupCard.tsx`** 是整张卡片，桌面和扩展共用。由上到下：译文 → 按需展开的面板 → 底部一行。
- **`Dock.tsx`** 底部一行，按宽度分三档：正常、窄（< 420）、紧（< 372）。双击空白处展开成完整窗口。
- **`Rail.tsx`** 模式切换；**`LanguagePicker.tsx`** 语言，常用的在前，展开后可以搜索全部约 70 种；**`StatusChip.tsx`** 思考和精修的进度；**`Explanation.tsx`** 精修改了什么。
- **`Answer.tsx`** 译文本体：普通文字、词典条目（`format.ts`）、Markdown、公式（`Latex.tsx`）、错误和长文本提示。
- **`Fold.tsx`** 面板的展开和收起。展开前先用 `onReserve` 要好高度，免得动画期间一帧一帧地改窗口。
- **`windowFit.ts`** 让浮窗露出的部分和卡片一样高（见下节）；**`motion.ts`** / **`placement.ts`** 展开与吹散；**`drag.ts`** 空白处拖动。

### 浮窗窗口：为什么「一次显示只有一个尺寸」

窗口每次显示时就定成这次可能的最大高度，之后**不再改尺寸**，卡片贴着靠近选区的那条边。`fit_inline_lookup(height)` 只改窗口的可见区域（`SetWindowRgn`），看不见的部分不挡鼠标。

原因：窗口改尺寸时，在页面重画之前会有一帧沿用旧画面，而且旧画面贴着窗口左上角。向下长时看不出来；向上长时，每多一行文字，整张卡片就向上跳一下再回来。

- 生成过程中每次多留 72px（`GROW_STEP`），并且提前留出下一行（`NEXT_LINE`），文字不会被切掉。生成完再收紧到刚好。
- Windows 会把顶部拖出屏幕的窗口拉回来。向上长的浮窗上方有一大块看不见的窗口，所以 `guard_inline_window` 拦住这一步，只要看得见的部分在屏幕内就行。
- 用 `inline_bounds()` 取看得见的部分的位置，不要直接用 `outer_position()`。

### 完整窗口：`src/tauri/translator/`

- **`TranslatorView.tsx`** 总装和快捷键；**`Toolbar.tsx`** 顶栏；**`SourceCard.tsx`** / **`ResultCard.tsx`** 原文和译文；**`styles.ts`** 里 `WIDE = 820` 是左右分栏的门槛。
- **`HistoryView.tsx`** / **`VocabularyView.tsx`** 历史和生词本，盖在同一个窗口里；**`Recent.tsx`** 空着时显示最近几条。
- **`trail.ts`** 后退/前进，记 50 步；**`words.ts`** 选中词的处理；**`image.ts`** 图片识字；**`useOfferLookup.ts`** 在自己的窗口里选字也出光球（鼠标钩子不处理本进程的窗口，由页面调 `offerLookup` 告诉它）。
- **`src/tauri/hotkeys.ts`** 注册全局快捷键。只有这个窗口的页面注册，保存设置后立刻重新注册；注册不上会发通知，并在设置里标出来。

### 设置：`src/tauri/settings/`

- **`sections.ts`** 是目录：每一页有哪些设置、搜索时的关键词。`openSettings(section)` 从别处直接打开某一页。
- **`rows.tsx`** / **`controls.tsx`** 行和控件；**`pages/`** 九个页面。
- **`save.ts`** + **`saveQueue.ts`**：改了就存，一次接一次地写，失败的留着重试，关窗口前会写完。写完发 `configUpdatedEvent`，所有窗口立刻换上新设置。
- **`providers.ts`** 各服务商要填什么；**`probe.ts`** 「测试连接」，发一个很短的请求并量出首字时间。
- **`HotkeyField.tsx`** 录快捷键。录的时候用 `hotkeys-paused` 事件让已有的快捷键先停下。

### 其他前端文件

- **`src/common/design/tokens.ts`**：全部颜色、阴影、字体、曲线。浮窗、完整窗口、设置都用它。
- **`src/common/systemAccent.ts`**：Windows 强调色换算成 CSS 变量，取法和 WinUI 一致。光球和浮窗每次显示都重读。
- **`src/tauri/components/Surface.tsx`**：窗口底色，并把标题栏刷成同一个颜色（开着 Mica 时交还给系统）。
- **`src/tauri/hooks/useSettingsSync.ts`**：别的窗口存了设置，这个窗口重读。
- **`src/tauri/analytics.ts`**：顶替 `@aptabase/tauri`，先看统计开关再发。
- **`src/tauri/bindings.ts`** 是手工维护的（release 构建不会重新生成）。加了 Rust 命令，要在这里和 `main.rs` 的 `collect_commands!` 里都补上。

### Rust：`src-tauri/src/`

**`mouse_hook.rs`：手势与光球**
- 钩子回调只投递；其余都在 worker 线程，回调还包了 `catch_unwind`。
- **「文本类光标」** = I 形光标或程序自绘的光标。系统的箭头、手形、缩放、十字、忙碌、隐藏光标都不算。同一串连击里任一击满足就算（Win11 记事本第三击时光标已经变了）。
- **全屏**：独占全屏用 `QUNS_RUNNING_D3D_FULL_SCREEN` 判定。`QUNS_BUSY` 会因副屏的任意全屏窗口成立，不能用。无边框全屏由 `fullscreen_window_at()` 看按下点那个窗口是不是铺满显示器；带标题栏的最大化窗口和桌面不算。
- **黑名单**：`process_names_at` 从按下点的窗口一路走到顶层窗口，收集沿途每个进程名，任一命中就不出。所以填 `et.exe` 只屏蔽 WPS 表格，填 `wps.exe` 屏蔽它里面的所有组件。
- **光球位置**：`selection_lines()` 每行一个矩形，离松开点 32px 内才可信。依次试 末行右侧 → 末行下方 → 首行上方 → 首行左侧，`spot_taken` 查圆心和四角有没有被别的窗口或工具栏占住。出现后约 250 / 650 / 1250ms 再查三次。
- **光球寿命**：由 `OrbRules` 控制，每次出光球时读一次设置。「按键」用 `GetAsyncKeyState` 判断，忽略一开始就按着的键。
- 平时整窗点击穿透，光标进入圆形命中区才接收点击。

**`selection.rs`：取词**
- `uia` 模块：连接 600ms、事务 400ms 超时。密码框返回 `Protected`，任何方式都不读。
- 复制取词：快照剪贴板全部格式（250ms / 单格式 32MB / 总 64MB 上限，超限就放弃取词，不丢用户的剪贴板）→ Ctrl+C → 最多等 450ms；剪贴板没变化就完全不碰它。写回时打上「不进历史、不上云」的标记。
- `paste_text`：替换原文时用，粘贴后等 350ms 再还原剪贴板。

**`foreground.rs`：拿前台**
- `bring_to_front(&window)` 代替 Tauri 的 `set_focus()`。后者在 Windows 不让抢前台时会模拟按一下 Alt，用户的程序也会收到：记事本会停在菜单里，接下来打的字都成了菜单命令。
- `keep_menus_closed()`：全局快捷键带 Alt 或 Win 时，松开后不会打开菜单或开始菜单。

**`windows.rs`：窗口**
- **所有窗口共用一个 WebView2 环境**，在 `checked_build` / `build_window` 里生效，新窗口一律用它们创建。
- **建窗失败**：已有别的窗口，或报 `0x80010108`，就自动重启自己（最多连续 3 次）；运行时真的缺失才弹对话框。
- **WebView2 崩溃**：`watch_webview_failures` 挂 `ProcessFailed`。浏览器进程退出时，所有窗口都救不回来，只能带 `--webview-recovery=N` 重启；渲染进程崩溃只重载那一页。
- **后台创建的窗口要加 `.focused(false)`**，否则 WebView 一建好就把键盘抢走，窗口没显示也一样。
- `InlineSpot::beside` 选边，是纯函数，有单元测试；`get_current_monitor()` 返回鼠标所在的显示器。
- 浮窗在启动 3 秒后就在后台建好，第一次弹出不用等。

**其余**
- **`main.rs`**：单实例回调（再次启动调出完整窗口，带 `--silently` 时不动）、设置变更后刷新托盘和任务栏、注册命令。翻译窗口是否显示只由 Rust 决定。
- **`fetch.rs`**：流式请求。`warm_up_connection()` 在光球出现、连接闲置超过一分钟时发一个空请求，不带文字和密钥。中止请求可能比请求先到，由 `StreamAbortRegistry` 记着。
- **`insertion.rs`**：替换原文、把译文插回之前的输入框。`parse_hwnd` 要同时认十进制和十六进制。
- **`config.rs`**：读设置。读失败重试 5 次，避免开机时文件被占用而拿到空配置。
- **`tray.rs`**：打开主窗口、截图识字、选中文字后显示光球、设置…、退出。
- **`ocr.rs`**：Windows OCR，截图和贴进来的图片共用。

### 设置项

本 fork 新增的写在 `types.ts` / `settings-schema.ts` / `utils.ts`。光球、取词、宽度和动画速度 Rust 也要读，`config.rs` 里有同名字段。都只存本机，不走 WebDAV：

| 键 | 默认 | 说明 |
| :--- | :--- | :--- |
| `selectionReadMode` | `smart` | 取词方式：智能 / 兼容 |
| `selectionBlockedApps` | 空 | 每行一个进程名，忽略大小写、路径和 `.exe`。只影响光球 |
| `orbPosition` | `selection` | 光球位置：选中文字旁 / 鼠标松开处 |
| `orbAvoidToolbars` | 开 | 避开其他划词工具栏 |
| `orbOffInFullscreen` | 开 | 全屏程序里不出光球 |
| `orbHideOnIdle` + `orbIdleSeconds` | 关 / 8 秒 | 光标久未靠近就收起 |
| `orbHideOnLeave` + `orbLeaveDistance` | 关 / 160 | 光标离远就收起 |
| `orbHideOnScroll` / `orbHideOnKeyboard` / `orbHideOnOtherButtons` | 关 | 滚轮 / 按键 / 右键中键 |
| `motionSpeed` | 1.2 | 光球和浮窗的动画速度 |
| `inlineLookupWidth` | 420 | 浮窗宽度，拖过就记住，没有界面 |
| `inlineAutoCloseAfterCopy` | 关 | 复制后收起浮窗 |
| `inlineShowCloseButton` | 关 | 浮窗显示关闭按钮 |
| `draftFirst` | 开 | 先出快译，再精修 |

改过默认值的上游设置：`useCompactLookup`（桌面端开）、`autoHideWindowWhenOutOfFocus`（开）、`alwaysShowIcons`（开）、`disableCollectingStatistics`（**开**，即默认不统计）。

WebDAV 会同步服务商和密钥、语言、主题和字号、思考、动作；不同步快捷键、光球、窗口、代理、历史和生词本（见 `webdavSettingKeys`）。

### 与上游的关系

- 合并上游：`git fetch upstream && git merge upstream/main`。2026-12-25 时已是最新。
- **`Translator.tsx`、`Settings.tsx`、三份 `translation.json` 和上游完全一样**，合并时直接取上游的。桌面端已经不用它们，它们只服务浏览器扩展和油猴脚本。
- 旧的历史窗口、生词本、动作管理器、悬停查词等组件留着，也是因为 `Translator.tsx` 还在引用。
- **合并时要留意的共用文件**：
  - `common/` 下的 `translate.ts` `types.ts` `utils.ts` `settings-schema.ts` `lang/index.ts`
  - `common/engines/` 下的 `abstract-engine` `abstract-openai` `claude` `deepseek` `gemini` `interfaces` `ollama`
  - `common/internal-services/` 下的 `db.ts` `history.ts`
  - `common/components/SpeakerIcon.tsx`、`common/hooks/usePinned.ts`、`vite.config.tauri.ts`
- 浏览器扩展的划词卡片（`InlineLookupContainer.tsx`）也换成了 `LookupSession` + `LookupCard`，但只过了类型检查，没有在浏览器里跑过。

---

## 5. 事件与命令契约

**先记住一条**：JS 里不带目标的 `listen()` 会收到**所有**事件，包括 `emit_to` 发给别的窗口的。只想收发给自己的，用 `useWindowEvent`。

### 事件：Rust → 页面

| 事件 | 接收 | 内容 |
| :--- | :--- | :--- |
| `inline-lookup-shown` | 浮窗 | `{ showSeq, placement: { placement: 'below'\|'above', originX, originY, scale } \| null, height, maxHeight, inPlace, sourceEditable, motionSpeed, text, handoff }`。`placement` 为 `null` 表示留在原处；`inPlace` 表示固定着、原地换内容；`text` 和 `handoff` 二选一。`originX/Y` 是展开的起点，物理像素，相对靠近选区的那条边；`height` / `maxHeight` 是逻辑像素 |
| `lookup-handoff` | 完整窗口 | 浮窗的 `LookupState`（JSON 字符串） |
| `change-text` | 完整窗口 | 要翻译的文字。空字符串表示截图里没认出字 |
| `toggle-orb` | 完整窗口 | 托盘里点了光球开关 |
| `thumb-shown` | 光球 | `{ fromX, fromY, speed }`，重放入场 |
| `thumb-hover` | 光球 | `boolean`，光标进出圆形命中区 |
| `thumb-hide` / `thumb-open` | 光球 | 退场 / 点击后绽开 |
| `config-updated-event` | 全部 | 设置已保存 |
| `webdav-sync-tick` | 完整窗口 | 到点同步 |
| `tts-download-progress` | 正在朗读的窗口 | 本地语音的下载进度 |
| `fetch-stream-status-code` / `fetch-stream-chunk` | 发请求的窗口 | 流式响应 |

### 事件：页面发出的

| 事件 | 方向 | 内容 |
| :--- | :--- | :--- |
| `config-updated-event` | 保存设置的窗口 → 全部，含 Rust | Rust 据此清配置缓存、重建托盘菜单、应用任务栏设置 |
| `abort-fetch-stream` | 页面 → Rust | 中止请求，可能比请求先到 |
| `hotkeys-paused` | 设置 → 完整窗口 | `boolean`，录快捷键时暂停已有的 |
| `hotkey-failed` | 完整窗口 → 设置 | `{ name, hotkey }`，注册不上 |

`localStorage['settings:section'] = "<页面> <时间戳>"` 告诉设置窗口打开哪一页，10 秒内有效。

### 常用命令（`src/tauri/bindings.ts` → Rust）

| 命令 | 说明 |
| :--- | :--- |
| `fitInlineLookup(height)` | 浮窗露出多高（逻辑像素） |
| `getInlineLookupShown()` | 最近一次 `inline-lookup-shown` 的内容。页面加载得比事件晚时用来补 |
| `dismissInlineLookupWindow(showSeq)` | 退场动画结束后隐藏。`showSeq` 已经不是最新的就什么都不做 |
| `setInlineLookupPinned(pinned)` | 固定 / 取消 |
| `expandInlineLookup(handoff)` / `showInlineLookupWindowCommand(handoff)` | 展开成完整窗口 / 收回浮窗 |
| `replaceSourceText(text)` | 替换来源程序里的选区。必须在浮窗隐藏**之前**发出 |
| `insertTranslationIntoPreviousInput(text)` | 把译文插回打开完整窗口之前的输入框 |
| `offerLookup(text, lines)` | 在我们自己的窗口里选了字，请 Rust 出光球 |
| `recognizeImage(png)` | 图片识字（base64） |
| `paintTitleBar(color)` | 标题栏颜色 `#rrggbb`，`null` 交还系统 |
| `autoHideTranslatorWindow()` | 点到别处时收起完整窗口；浮窗或设置在前面时不收 |
| `showSettingsWindowCommand()` | 打开设置 |
| `getSystemAccent()` | Windows 强调色的整套色阶 |

### 键盘

- **浮窗**：`Esc` 关闭；`Ctrl+C` 复制译文（加 `Shift` 复制并关闭）；`Ctrl+Shift+Enter` 替换原文；`Ctrl+Enter` 展开；`Alt+1–4` 切换模式。
- **完整窗口**：`Enter` 翻译，`Shift+Enter` 换行；`Alt+1…n` 切换动作；`Alt+←/→`、`Ctrl+[ ]` 或鼠标侧键 后退/前进；没选中文字时 `Ctrl+C` 复制译文；`Ctrl+Shift+Enter` 插入到之前的输入框；`Ctrl+,` 打开设置；`Esc` 离开历史或生词本。在窗口里任何地方打字或粘贴，都会进到原文框。

---

## 6. 视觉与动效设计规范

所有颜色、阴影、字体和曲线都在 [src/common/design/tokens.ts](src/common/design/tokens.ts)，由 `designTokens(isDark, accent)` 生成 `--nt-*` 变量。**组件里不写死色值**；缺哪个就在这里加。

- **层次**：窗口底色 `--nt-canvas`（浅 `#f4f5f8`，深 `#121318`）→ 卡片 `--nt-card` → 控件底 `--nt-fill`。标题栏刷成和 `--nt-canvas` 一样的颜色。浮窗卡片不透明。
- **文字**四档：`--nt-text-strong`、`--nt-text`、`--nt-text-2`、`--nt-text-3`，对比度都不低于 4.5:1。
- **强调色**跟随 Windows，取法和 WinUI 一致（浅色主题用 Dark1，深色主题用 Light2）。只用在选中、焦点、链接和主按钮上。成功是绿，错误是红，不用强调色代替。
- **字体**：`FONT_STACK`，拉丁字母用 Segoe UI Variable，中文用微软雅黑 UI。界面字号 11.5 / 12.5 / 13 / 14.5。译文字号按用户的设置。
- **圆角**：浮窗卡片 16；完整窗口和设置的卡片 14；菜单、模式栏 10–11；按钮 7.5–8。
- **浮窗外框**：卡片四周留 16px 给阴影（`FRAME_PADDING`，Rust 里是 `INLINE_FRAME_PADDING`）。
- **动效曲线**
  - 入场 `240ms cubic-bezier(0.16, 1, 0.3, 1)`
  - 退场 `130ms cubic-bezier(0.4, 0, 1, 1)`
  - 弹簧（滑块、图钉、光球）`240–280ms cubic-bezier(0.34, 1.56, 0.64, 1)`
  - 系统开着「减少动态效果」时，一律换成最短的淡入淡出。
- **动画速度**：光球和浮窗的入场、展开、收起、吹散都除以 `motionSpeed`；悬停、按压这类反馈不受影响。下面写的是 1× 的数值。
- **展开**（460ms）：`clip-path` 圆从光球半径长到盖住整张卡，同时以光球圆心为原点从 0.9 放大到 1；带 `data-reveal` 的行依次淡入。
- **吹散**（440ms）：在同一个原点开一个向外扩大的洞，边缘有 56px 的软边；每一行在洞碰到它时淡出、模糊、向外漂 4px。遮罩挂在外框上而不是卡片上，否则阴影会在第一帧突然消失。
- **光球**
  - 72px 透明窗口里的 32px 圆盘。入场 380ms、绽开 260ms、淡出 150ms。
  - 图标坐标是照字体轮廓量出来的，换字体或字号要重新量。
  - 悬停态由 Rust 的事件驱动，不用 `:hover`：光标离开后窗口恢复点击穿透，网页收不到 mouseleave，`:hover` 会卡住。
- **写给人看的话**：短，说清楚发生了什么、能做什么。错误提示一定带一个能点的下一步。

### 改浮窗尺寸时要一起改的地方

1. `windows.rs` 的 `INLINE_*` 常量。
2. `card/windowFit.ts` 的 `MIN_WIDTH` / `MAX_WIDTH` / `DEFAULT_WIDTH` / `MIN_HEIGHT`。
3. `card/styles.ts` 的 `FRAME_PADDING`。
4. `preview/host.ts` 的 `POPUP`。
5. 本手册第 1 节和第 6 节。
6. 在调试页里把浮窗拖到最窄（340），看底部一行放不放得下。

### 改光球尺寸时要一起改的地方

`ThumbWindow.tsx` 的圆盘直径、`windows.rs` 的 `THUMB_WINDOW_LOGICAL_SIZE`（要装得下放大后的圆盘和阴影）、`mouse_hook.rs` 的 `ORB_LOGICAL_SIZE` / `ORB_SIDE_OFFSET` / `ORB_LINE_OFFSET`、展开动画的起始半径，以及 `orb_origin` 的单元测试。

---

## 7. 本机避坑清单（必读）

### 环境与部署

1. **PowerShell 不让跑 `.ps1`**：直接敲 `npm` / `pnpm` 会报错，始终用 `npm.cmd`、`pnpm.cmd`。
2. **完整性标签：每次替换 exe 后必须标成 `H`**
   - `D:\.workspace` 带有会被继承的 Low 标签。新复制进去的 exe 会继承它，读写不了 `%TEMP%`，WebView2 也起不来，直接闪退。
   - 为什么是 `H` 而不是 `M`：本机关了 UAC（`EnableLUA=0`），桌面上的程序都是 High。翻译器只要低一级，Windows 就会拦住它：托盘图标不出现、鼠标钩子收不到输入、Ctrl+C 取词无效，进程活着却没有任何入口。
   - 标成 `M` 的程序打开网页时，还会触发 Edge 的提示「现有实例正在以提升的权限运行」。以后放进 `D:\.workspace` 的新程序也要标 `H`。
   - 自检：`icacls D:\.workspace\@Tools\NextAI-Translator\app\app.exe | Select-String Mandatory` 应显示 `High Mandatory Level`。
3. **不要从 AI 的隔离终端拉起桌面 GUI**：它在一个看不见的桌面上，用户看不到窗口，单实例锁还会让用户自己也启动不了。请用户双击快捷方式，或者用 computer use 在真实桌面上启动。
4. **搬动仓库目录后**
   - pnpm 的链接是绝对路径，要重装：`$env:CI = 'true'; pnpm.cmd install --offline --frozen-lockfile --config.confirmModulesPurge=false`。
   - 快捷方式、Run 自启项、Uninstall 信息、`HKCU\Software\yetone\NextAI Translator`、完整性标签都要跟着改。
5. **密钥**：用户配置在 `%APPDATA%` 下，不进仓库。打印配置时必须对 API Key 脱敏。

### 窗口与焦点

6. **不要用 `set_focus()`**，用 `foreground::bring_to_front`。前者会模拟按 Alt，用户的程序也会收到。
7. **WebView 一创建就抢键盘**，窗口没显示也一样。后台建的窗口要加 `.focused(false)`。
8. **向上长的窗口不能靠改尺寸**：会有一帧画错位置。固定尺寸，只改可见区域。
9. **给窗口设了区域（`SetWindowRgn`）之后**
   - Windows 会改用旧式边框来画它，焦点变化时透明窗口外沿会多一圈白边。`guard_inline_window` 拦掉 `WM_NCPAINT` 和 `WM_NCACTIVATE` 的重画。
   - 窗口位置和尺寸不再等于看得见的部分，取位置用 `inline_bounds()`。
10. **tao 会重写窗口的扩展样式**：`hide()`、`set_always_on_top()` 之后，`WS_EX_NOACTIVATE` 等标志会被抹掉。所以每次 `show_thumb` 都重新设一遍。
11. **`get_inline_lookup_window` 里有一把创建锁**：别的线程正在建窗口时，不要在主线程调用它。
12. **关窗口**：Rust 只拦下完整窗口的关闭（改为隐藏），别的窗口都会销毁。页面里的 `onCloseRequested` 会先拦住关闭，等处理函数跑完再销毁，设置窗口靠它写完最后一次保存。
13. **隐藏的页面可能被挂起**：关掉浮窗之后才要做的事（如替换原文），必须在隐藏之前把命令发出去。

### WebView2

14. **运行时会在程序运行途中被更新**
    - 旧版只要还有进程在用就会保留，但新建窗口会选新版，于是报 `0x80010108`。所以所有窗口共用一个环境。
    - 排查时对比：数据目录的 `EBWebView\Last Version`、注册表 `HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}` 的 `pv`、`C:\Program Files (x86)\Microsoft\EdgeWebView\Application` 下各目录的时间。
    - 复现：用环境变量 `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` 指定旧版开第一个窗口，清掉变量后在同一个数据目录再开一个。
    - RivaTuner / MSI Afterburner 会把 DLL 注入 WebView2 弄崩它。程序会自动重启自愈；根治靠 RTSS 里给 `msedgewebview2.exe` 建的配置（本机已建，`D:\MSI Afterburner\RivaTuner Statistics Server\Profiles\`）。崩溃报告在 `EBWebView\Crashpad\reports`。

### 编译与调试

15. **从 Git Bash 里跑 cargo，会先找到 Git 自带的 `link.exe`** 而链接失败。要让 vcvars 最后改 PATH。
16. **Vite 不能盯着 cargo 的输出目录**：编译时文件被锁，开发服务器会直接退出。`vite.config.tauri.ts` 里已经忽略。
17. **release 版没有控制台和 devtools**。临时排查可以让 `fetch.rs::log_perf_line` 写到 `%TEMP%`，前端用 `commands.logPerfLine()` 打点，**查完必须删掉**再提交。
18. **vitest 里的 `localStorage`**：Node 26 自带的那个会盖住 jsdom 的，测试里用 `vi.stubGlobal('localStorage', …)`。
19. **CSS `zoom`**（设置页按界面字号缩放）会把 `vh` 也放大，`getBoundingClientRect` 又不受影响。坐标换算用 `settings/geometry.ts` 的 `zoomOf`。

### 取词

20. **鼠标钩子的回调必须极快**：任何阻塞都会拖慢全系统的鼠标，超时后 Windows 会悄悄摘掉钩子，表现为「用着用着光球不出了」。新逻辑一律放到 worker 线程。钩子只能装一次。
21. **不要用 `GetLastInputInfo` 判断「用户在打字」**：触控板接触、笔、别的程序注入的事件都会刷新它。
22. **UI Automation**：坐标是物理像素。Chromium 和 Electron 程序第一次被查询时才开始建无障碍树，头几次可能什么都读不到。
23. **已知边界**
    - 自绘 I 形光标又不支持 TextPattern 的冷门程序，拖选后不出光球，用快捷键取词。
    - 兼容模式下，目标程序自己的 Ctrl+C 仍会进 Win+V 历史，我们只能给「还原」那次打标记。
    - DPI 不感知的老程序在缩放屏上报的插入符位置可能有偏差。

---

## 8. 阶段与完成状态

| 提交 | 日期 | 内容 |
| :--- | :--- | :--- |
| `f257242` | 12-11 | **基线**：极简浮窗、光球、关闭自动更新、二次启动调出主窗口 |
| `185f24e` | 12-11 | 手势移到 worker 线程；取词时保留剪贴板；浮窗不再闪旧结果 |
| `6712d1a` | 12-12 | UI Automation 智能取词；语言菜单、停止、错误分类、替换原文 |
| `e8cdf44` | 12-12 | 超 8000 字先确认；黑名单；快捷键浮窗出现在选区旁 |
| `ab2c671`…`6c85c9d` | 12-12 | 光球重设计；去掉标题栏，控件收进一行；光球消失规则做成设置 |
| `8529d8d` | 12-13 | WebView2 崩溃后自动恢复；开机自启不再弹窗 |
| `0d8ee6d`…`235e639` | 12-13 | 「吹散」动画；Windows 11 风格光球；跟随系统强调色 |
| `9fe2d21` | 12-13 | 全屏程序里不出光球；动画速度设置 |
| `9210b35` 起 | 12-13 | 源码与安装目录合并；推送到 GitHub 公开 fork |
| `be54fdc` | 12-16 | 修复 WebView2 运行时后台更新后弹浮窗报错 |
| `90179fd` | 12-25 | 合并上游 9 个修复 |
| `78c9006` | 12-25 | **调试页**：在浏览器里跑所有窗口 |
| `05dd9da` | 12-25 | **浮窗重写**：自己发请求；先快译再精修；一次显示一个事件；卡片拆成小组件 |
| `4aa476e` | 12-25 | 光球出现时预热到服务商的连接 |
| `c9a36cf` | 12-25 | **完整窗口重写**：历史和生词本在窗口内、后退前进、贴图识字、宽屏分栏 |
| `5b91684` | 12-25 | **设置重写**：改了就存、可搜索、测试连接、录快捷键；统计默认关；中文托盘 |
| `5a496c7` | 12-25 | 拿前台不再按 Alt；词典条目收拾干净；标题栏同色 |
| `ae7849d` | 12-25 | 浮窗一次显示只有一个窗口尺寸，向上长时不再跳动；后台建的浮窗不再抢键盘 |
| `7e4ac0b` | 12-25 | 去掉浮窗外沿的白边；收回再展开的同一条不再多算一步 |

### 还没实测

- 全屏不出光球（`orbOffInFullscreen`）没在真的游戏里验证过。
- 开机自启（`--silently`）没在这一轮的版本上重新验过。
- 完整窗口的后退/前进只在调试页里测过跨条目的情况。
- 右键托盘菜单没点过，工具没有权限。
- 从文件选择框挑图片没走完，选择框属于 WebView2 进程，工具操作不了；粘贴图片是好的。
- 多块显示器、不同缩放之间拖动浮窗：本机只有一块屏。
- 程序运行途中 WebView2 被更新：只在隔离的小程序里复现并验证过。
- 浏览器扩展的新卡片只过了类型检查。

---

## 9. 后续可迭代方向

- 划词后直接弹浮窗、跳过光球的开关。
- 浮窗里也能用自定义动作（现在只有翻译、润色、总结、解释四个；完整窗口里都能用）。
- 历史记录按动作筛选。
- 浏览器扩展实际跑一遍，跟上桌面端的卡片。
