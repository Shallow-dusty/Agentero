# poco-ai/Agentero#1351 After 验证（仅第 3、4 项）

head_sha: 58175984

- 完整 SHA：`58175984252f6e2540105364a7fb4898fe3478b7`（`Shallow-dusty/Agentero` `origin/review/1351-after`），detached checkout，已核对 HEAD，未改任何源码，未向代码分支推送。
- 对照基线：`9ca783a8`（Before 产物见 `artifacts/1351-before-repro`）。`Cargo.lock` / `package.json` / `pnpm-lock.yaml` 与基线相同。
- Issue：https://github.com/poco-ai/Agentero/issues/1351

## 结论

| 场景 | 内容 | 结果 |
|---|---|---|
| A · 第 3 项 | 主工作区与右栏标题规则一致 | **PASS** |
| B · 第 4a 项 | 右栏右键菜单有 Rename | **PASS** |
| B · 第 4a 项 | 双击右栏标题进入原地编辑 | **PASS** |
| C · 第 4b 项 | 主工作区改名 `ideas`→`methods`，右栏/文件树/磁盘同步 | **PASS** |
| C · 补测 | 改名后两栏读写同一文件、无旧缓存 | **PASS** |
| C · 双向 | 右栏双击改名 `methods`→`methods2`，主工作区/文件树/磁盘同步 | **PASS** |

## 环境（与 Before 对齐）

| 项 | 值 |
|---|---|
| OS | macOS 26.6.2 (build 25G83), arm64 (Apple Silicon) |
| 屏幕 | 1600x1200 pt，1x 缩放（1280x800 pt 区域截图为 1280x800 px） |
| 启动方式 | `pnpm install` → `pnpm tauri dev`（debug 构建；因磁盘紧张加了 `CARGO_INCREMENTAL=0`，不影响产物行为） |
| Tauri | tauri 2.12.5 / tauri-runtime-wry 2.12.3 / wry 0.57.2（Cargo.lock，与基线相同） |
| WebView | 系统 WKWebView，WebKit CFBundleVersion 21624.5.1.11.3 |
| Node / pnpm | v24.21.0 / pnpm 11.5.3 |
| 窗口 | 1280x800 pt，位置 (40,300)，`osascript` System Events 设定 |
| 主题 | Light（沿用 Before 引导时的设置） |
| 截图 | `screencapture -x -R40,300,1280,800` |

## 样例 Vault

Before 用过的 Vault 已移到 `~/Documents/repro-1351-vault.before-run`，在原路径重新建：

1. `agentero-cli vault create ~/Documents/repro-1351-vault`
2. `agentero-cli --vault ~/Documents/repro-1351-vault paper import pdf "Attention Is All You Need.pdf"`（与 Before 同一份 1 页 PDF，24714 字节）→ `metadata.json` `"title": "Attention Is All You Need"`
3. `NOTES.md` 用 Before 的内容逐字节覆盖；新建 `ideas.md`（内容与 Before 相同，`cmp` 一致）：

```md
# Ideas

- Try sparse attention on long documents.
```

4. 应用首次打开时弹出 Paper backfill，点 Start backfill（生成 `PAPER.md` / `source/`，与 Before 同）。

## 布局准备（与 Before 相同步骤）

1. 关闭上次运行残留的 tab；左栏论文右键 **Open notes** → 「PDF | 笔记列」。
2. 左栏树里点 `NOTES`、再点 `ideas`：笔记列仍是原地替换（这部分不在 #1351 第 3、4 项范围内，行为与基线相同）。
3. 把树里的 `ideas` 拖到笔记列中央，笔记列出现 `Attention Is All Y…` 和 `ideas` 两个 tab。
   - 和 Before 一样，这一拖会把文件路径文本插进 NOTES.md 末尾；已在磁盘上恢复原内容，应用自动重新加载（与 #1351 无关，After 分支未改这里）。
4. 右栏：`+` → **Current paper notes**（右栏 tab 直接显示 `Attention Is All You …`）；`+` → 搜索 `ideas` → 选 `papers/Attention-Is-All-You-Need/ideas.md`。关闭 Agent tab（右栏没有 File tree tab）。
5. 收起左栏；PDF 列拖到最窄（约 205/1024），笔记列与右栏的分界与 Before 相同（约 690/1024）。

## 场景与结果

### A · 第 3 项 → `screenshots/after-titles.png` — PASS

- 主工作区笔记列：`Attention Is All Y…`（悬停提示 `Attention Is All You Need`）/ `ideas`。
- 右栏：`Attention Is All You …` / `ideas`。
- 不再出现 `NOTES.md` / `ideas.md`。

### B · 第 4a 项 → `screenshots/after-context-menu.png`、`screenshots/after-inline-rename.png` — PASS

- 拼图左：主工作区 `ideas` 右键菜单，首项 **Rename**（与 Before 相同）。
- 拼图右：右栏 `ideas` 右键菜单，首项 **Rename**，其后 Move to Main Area / Copy path / Close / Close Others / Close All / New Tab Group（Before 没有 Rename）。
- 双击右栏 `ideas` 标题：tab 变成输入框，`ideas` 全选（`after-inline-rename.png`）；Esc 取消，名字不变。
- 右栏右键 → Rename 同样进入输入框，Esc 取消。

### C · 第 4b 项 → `screenshots/after-rename-synced.png` — PASS

1. 两栏都打开 `ideas`；主工作区 `ideas` 右键 → Rename → 输入 `methods` → 回车，提示 "Renamed and updated 0 linked files."。
2. 磁盘：`ideas.md` 变为 `methods.md`，内容不变。
3. 展开左栏：文件树、主工作区 tab、右栏 tab 都显示 `methods`（截图）。
4. 读写：两栏内容一致；在右栏和主工作区编辑器各输入一段文字，另一栏实时显示同样内容，磁盘 `methods.md` 同步写入；从磁盘把文件恢复成原内容后，两栏都重新加载为原内容。没有看到旧缓存。
   - 注：测试时 End 键没把光标移到行尾，输入的文字插在了行中间，但两栏和磁盘三处一致，已恢复。

### C · 双向补测（右栏 → 主工作区）→ `screenshots/after-rename-bidirectional.png` — PASS

1. 双击右栏 `methods` 标题 → 输入 `methods2` → 回车，提示 "Renamed and updated 0 linked files."。
2. 磁盘 `methods.md` → `methods2.md`；右栏 tab、主工作区 tab、左栏文件树都显示 `methods2`。

## logs/

- `agentero.log`：本次运行的应用日志（从 `~/Library/Logs/com.poco-ai.agentero/agentero.log` 截取本次启动之后的部分），没有 ERROR，改名不产生日志行。
- `tauri-dev.log`：`pnpm tauri dev` 输出（去掉 ANSI）。run 1：第一次编译因磁盘满失败，清理 `target/` 中旧的中间产物后成功，应用启动；中途我误点了窗口关闭按钮，应用退出。run 2：直接重新启动（不用重编），之后所有场景都在 run 2 完成。
- `vault-layout.txt`：双向改名之后的 Vault 文件列表、`metadata.json` 和 `methods2.md`。
