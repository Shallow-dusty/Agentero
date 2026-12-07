# poco-ai/Agentero#1351 Before 复现（仅第 3、4 项）

baseline_sha: 9ca783a8

- 完整 SHA：`9ca783a8b02e4e386e5fe4aee98cf5c6e539ae7a`（upstream `main`，Merge PR #1356），detached checkout，未改任何源码。
- Issue：https://github.com/poco-ai/Agentero/issues/1351

## 环境（After 需完全对齐）

| 项 | 值 |
|---|---|
| OS | macOS 26.6.2 (build 25G83), arm64 (Apple Silicon) |
| 屏幕 | 1600x1200 pt，1x 缩放 |
| 启动方式 | `pnpm install` → `pnpm tauri dev`（debug 构建） |
| Tauri | tauri 2.12.5 / tauri-runtime-wry 2.12.3 / wry 0.57.2（Cargo.lock） |
| WebView | 系统 WKWebView，WebKit CFBundleVersion 21624.5.1.11.3 |
| Node / pnpm | v24.21.0 / pnpm 11.5.3 |
| 窗口 | 1280x800 pt，位置 (40,300)，用 `osascript` System Events 设定 `size of window 1 to {1280, 800}` |
| 主题 | Light（首次启动引导里选 Light，默认配色） |
| 截图 | `screencapture -x -R40,300,1280,800`（只截窗口区域，1280x800 px） |

## 样例 Vault

路径 `~/Documents/repro-1351-vault`，用 `agentero-cli vault create` 新建（带默认 `.agents/`、`notes/`、`thesis/` 模板），再用 `agentero-cli` 导入 1 个本地 PDF：

```text
papers/Attention-Is-All-You-Need/
├── Attention-Is-All-You-Need.pdf   # 本地生成的 1 页 PDF
├── NOTES.md                        # 主笔记（导入生成 + "## Summary" 一段）
├── ideas.md                        # 额外笔记："# Ideas" + 一条列表
├── PAPER.md / source/              # 应用解析生成
└── metadata.json                   # "title": "Attention Is All You Need"
```

`ideas.md` 内容：

```md
# Ideas

- Try sparse attention on long documents.
```

## 布局准备（三个场景共用）

1. 打开 Vault，关闭欢迎/引导弹窗；左栏 Library → 论文右键 **Open notes**，得到「PDF 正文 | 笔记列(NOTES.md)」阅读布局。
2. 左栏树里点 `ideas`：笔记列原地切到 ideas（基线行为是替换而非新增 tab）。
3. 为让笔记列同时有两个 tab：把左栏树里的 `ideas` 拖到笔记列中央放下，笔记列出现 `Attention Is All Y…`（NOTES.md）和 `ideas` 两个 tab。
   - 注意：此拖放在 WKWebView 里把文件路径作为文本插入了 NOTES.md 末尾，已在磁盘上手动删除该串、应用自动重载。After 复现时建议同样操作后检查 NOTES.md。
4. 右栏：`+` → **Current paper notes** 打开 `NOTES.md`；再 `+` → 搜索框输入 `ideas` → 选 `papers/Attention-Is-All-You-Need/ideas.md`。关闭右栏的 Agent / File tree tab，只留 `NOTES.md`、`ideas.md`。
5. 收起左栏，调整列宽：PDF 列最窄，笔记列和右栏各约 1/3。

## 场景与观察结果

### A · 第 3 项：标题规则不一致 → `screenshots/before-titles.png`

- 主工作区笔记列：主笔记 tab 显示论文标题 `Attention Is All Y…`（tab 有最大宽度被截断，截图中悬停提示显示完整 `Attention Is All You Need`），额外笔记显示 `ideas`。
- 右栏：同两份文件显示 `NOTES.md` / `ideas.md`（文件名带扩展名）。
- 结论：复现。

### B · 第 4a 项：右栏缺少原地重命名 → `screenshots/before-context-menu.png`

左右拼图（同一状态下分别右键）：

- 左：主工作区 `ideas` tab 右键菜单首项为 **Rename**，其后 Move to New Window / Move to Right Sidebar / Copy path / Close / Close Others / Close All / New Tab Group。
- 右：右栏 `ideas.md` tab 右键菜单为 Move to Main Area / Copy path / Close / Close Others / Close All / New Tab Group，**没有 Rename**。
- 双击右栏 `ideas.md` 标题：不进入编辑态，标题保持不变。
- 结论：复现。

### C · 第 4b 项：改名后右栏不跟随 → `screenshots/before-after-rename-stale.png`

1. 右栏保持打开 `ideas.md`。
2. 主工作区 `ideas` tab 右键 → Rename → 输入 `methods` → 回车。
3. 磁盘上 `ideas.md` 已变为 `methods.md`；主工作区 tab 和左栏文件树都显示 `methods`。
4. 右栏 tab 仍显示 `ideas.md`（点击激活后仍是旧标题），内容仍是旧缓存。
- 结论：复现。

## logs/

- `agentero.log`：应用日志（`~/Library/Logs/com.poco-ai.agentero/agentero.log`），无报错；重命名不产生日志行。
- `tauri-dev.log`：`pnpm tauri dev` 输出（去掉 ANSI 颜色）。前几次启动失败（Vite 180s 超时、磁盘满）后清理 `target/debug/incremental` 重跑成功。
- `vault-layout.txt`：场景 C 之后的 Vault 文件列表和 metadata.json。
