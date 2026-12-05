# #1316 final verification (macOS / WKWebView)

- result: PASS
- code_sha: `75cd75511e84fdba5578df5cb95f239bab4721dc` (`fix/1316-pdf-scroll-lag`, detached checkout, read-only)
- baseline_sha: `90c504b463d8a25eadeb52dd2e9257c43ac62227` (`upstream/main`)
- OS: macOS 26.6.2 (25G83), arm64, Tauri 2 / WKWebView, 60Hz display, window 1280x800 pt, light theme
- Scope: macOS only. Windows/WebView2 spot check is handled by a separate session and is not covered here.

## Setup and commands

| Step | Command | Exit |
| --- | --- | --- |
| checkout fix | `git checkout --detach 75cd75511e84fdba5578df5cb95f239bab4721dc` | 0 |
| checkout baseline | `git checkout --detach 90c504b463d8a25eadeb52dd2e9257c43ac62227` (only `src/index.css` differs, applied via Vite HMR + reload) | 0 |
| app | `pnpm tauri dev --no-watch` (Pi ACP, `ollama-cloud/gpt-oss:120b`) | running |
| probe | local-only `import "../tmp/perf-probe-1316"` in `src/main.tsx`, reverted with `git checkout -- src/main.tsx` afterwards (`logs/perf-probe-1316.ts.txt`) | 0 |
| cleanup | `git status --short` after revert: clean | 0 |

Scenario: Vault `vault1316`, `attention.pdf` open in the main pane, Agent sidebar with a long real transcript (paper summary with several overflowing code/LaTeX blocks, a short 2-line python block, a single-line ~400 char bash `curl` block, a json block). Probe scrolls the PDF viewport 240 frames x 40px and measures forced style/layout per frame (`getComputedStyle` + `offsetHeight`) and `document.getAnimations()`.

Wrap code block: Pi tool calls render as the generic tool card, not the terminal card, so no real `CodeBlockContent wrap` was produced. The probe clones the bash block with `data-wrap` set (synthetic wrap block) for both SHAs.

## Results

| Transcript | SHA | running animations | forced style/frame, PDF scrolling (mean) | idle (mean) |
| --- | --- | --- | --- | --- |
| real (8 code blocks) | 90c504b46 | 17 (16 `scroll-fade-reveal-*`) | 1.15 / 1.02 ms | 2.70 ms |
| real (8 code blocks) | 75cd75511 | 1 (`content-arrive`, finished, outside Agent) | 0.12 / 0.09 ms | 0.03 ms |
| inflated x20 (168 blocks, 30k nodes) | 90c504b46 | 337 (336 `scroll-fade-reveal-*`) | 8.77 / 8.80 ms | 7.00 ms |
| inflated x20 (168 blocks, 30k nodes) | 75cd75511 | 1 (same, outside Agent) | 0.33 / 0.31 ms | 0.09 ms |

Two scroll runs per SHA (`base` / `base2`). rAF frame interval stayed ~16.7 ms on this 60Hz VM in all runs, so no visible frame drops were observed here.

Code block rendering at 75cd75511 (`logs/probe-75cd755.jsonl`, `dom.code`):
- horizontally overflowing blocks: 8px painted horizontal scrollbar, `mask-image: none`, `animation: none`;
- short python block: no overflow, scrollbar height 0;
- synthetic wrap block: lines wrap; it still shows a scrollbar because one unbreakable token (the URL) is wider than the sidebar.

At 90c504b46 the same blocks have no scrollbar (height 0) and a right-edge fade mask with running `scroll-fade-reveal-*` animations.

Narrow window (900x800) + macOS "Show scroll bars: When scrolling" (`defaults write -g AppleShowScrollBars WhenScrolling`, app restarted, restored afterwards): overflowing blocks keep the 8px painted thumb, short block has none, 1 animation, forced style 0.16 ms scrolling / 0.05 ms idle.

## Screenshots

Same window (1280x800), entry (Agent transcript scrolled to the bash block), and theme:
- `screenshots/1316-before-code-fade.png`: 90c504b46, overflowing bash block cut off with a right-edge fade, no scrollbar.
- `screenshots/1316-after-code-scrollbar.png`: 75cd75511, overflowing bash block shows a native-style scrollbar thumb; short python block has none.
- `screenshots/1316-after-autohide-scrollbars.png`: 75cd75511 with auto-hide scrollbars, thumb still painted.
- `screenshots/1316-after-narrow-autohide.png`: 75cd75511, 900pt wide window with auto-hide scrollbars.

## Not covered

- Windows/WebView2 (separate session).
- 120Hz ProMotion visual smoothness: this VM is 60Hz; the per-frame cost drop is measured, user-visible stutter is not.
- Real terminal-card wrap block (synthetic `data-wrap` clone used instead).
- Dark theme.

## Windows / WebView2 spot check

PASS on Windows Server 2022 x64, WebView2 158.0.4370.61, same SHAs. Running animations: real transcript 10 -> 0, inflated x20 210 -> 0. Forced style/frame stayed ~0.02-0.03 ms with or without the fix, so the WKWebView slowdown does not reproduce on WebView2 and the fix causes no regression. Overflowing code blocks change from a right-edge fade to an 8px painted scrollbar. Details, commands, logs and screenshots: `windows/SUMMARY.md`.
