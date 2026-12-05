# #1316 final verification (Windows / WebView2 spot check)

- result: PASS
- code_sha: `75cd75511e84fdba5578df5cb95f239bab4721dc` (`fix/1316-pdf-scroll-lag`, read-only)
- baseline_sha: `90c504b463d8a25eadeb52dd2e9257c43ac62227` (`upstream/main`)
- OS: Microsoft Windows Server 2022 Standard 10.0.20348, x64; WebView2 Runtime 158.0.4370.61; no GPU; 1600x1200 display, app window maximized, light theme, 60Hz
- Node v24.22.2, pnpm 11.5.3, cargo 1.100.1

## Setup and commands

| Step | Command | Exit |
| --- | --- | --- |
| baseline checkout | `git checkout --detach 90c504b463d8a25eadeb52dd2e9257c43ac62227` | 0 |
| stage | `pnpm cli:bundle && pnpm dictionary:stage && pnpm pdfium:stage && pnpm adapters:stage` (`logs/stage.log`) | 0 |
| app | `pnpm tauri dev` (cold Rust build 19m23s; `logs/tauri-dev.log`) | running |
| Pi agent | `npm.cmd i -g pi-acp @earendil-works/pi-coding-agent`; Pi provider `ollama-cloud/glm-5.3-flash` | 0 |
| fix CSS | `git checkout 75cd75511e84fdba5578df5cb95f239bab4721dc -- src/index.css` (75cd755 only changes this file; applied via Vite HMR) | 0 |
| back to baseline CSS | `git checkout 90c504b463d8a25eadeb52dd2e9257c43ac62227 -- src/index.css` | 0 |
| probe | local-only `import "../tmp/perf-probe-1316"` in `src/main.tsx` (same probe as `../logs/perf-probe-1316.ts.txt`) | 0 |
| cleanup | `git checkout HEAD -- src/index.css src/main.tsx`; `git status --short` clean | 0 |

Scenario: vault `vault1316`, `attention.pdf` (arXiv 1706.03762) open in the main pane, Agent sidebar with a real Pi transcript (python, bash `curl`, json, TypeScript, text blocks plus a table; all overflow horizontally in the narrow sidebar). Probe scrolls the PDF 240 frames x 40px, measuring forced style/layout per frame and `document.getAnimations()`. Raw lines: `logs/probe-windows-webview2.log`.

## Results

| Transcript | CSS | running animations | forced style/frame, PDF scrolling (mean / p95) | idle (mean) | frame mean |
| --- | --- | --- | --- | --- | --- |
| real (5 code blocks, 1260 nodes) | 90c504b46 | 10 (`scroll-fade-reveal-s/e`) | 0.02 / 0.1 ms | 0.02 ms | 16.67 ms |
| real | 75cd75511 | 0 | 0.02 / 0.1 ms | 0.02 ms | 16.67 ms |
| inflated x20 (24440 nodes) | 90c504b46 | 210 | 0.03 / 0.1 ms | 0.03 ms | 16.67 ms |
| inflated x20 | 75cd75511 | 0 | 0.02 / 0.1 ms | 0.02 ms | 16.67 ms |

The fix removes all scroll-driven animations on WebView2 too. Chromium/WebView2 was not slowed by these animations in the first place (forced style ~0.02-0.03 ms both ways, no frames over 20 ms), so the WKWebView regression does not reproduce on Windows; the fix causes no regression there.

## Screenshots

Same window, entry (Agent transcript scrolled to the python/bash blocks) and theme:
- `screenshots/1316-windows-before-90c504b.png`: overflowing blocks cut off with a right-edge fade, no scrollbar.
- `screenshots/1316-windows-after-75cd755.png`: overflowing blocks show an 8px painted thumb, no fade.
- `screenshots/1316-windows-before-after.png`: side-by-side crop of the Agent panel.

## Not covered

- Short code block without overflow: in this sidebar width every block overflowed (the macOS run covers it).
- Real terminal-card `wrap` block, narrow window and dark theme on Windows.
- The painted thumb stays visible on Windows (no OS auto-hide setting was tested).
- Windows multi-window behavior.
