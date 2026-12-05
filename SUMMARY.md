# #1316 PDF scroll lag after Agent reply (macOS / WKWebView)

- code_sha: `0d7e527ee3f9ba12a26ff8e2fffc61cec8bc185f` (branch `review/1316-pdf-scroll-lag`, parent = poco-ai/Agentero main `90c504b46`)
- Conclusion: **PASS** (root cause measured on macOS; fix verified in the live desktop app. Caveat: frame drops themselves were not visible on this VM's 60 Hz display, see below)

## Root cause
Agent replies render code blocks with shadcn `CodeBlockContent`, whose `scroll-fade-x` utility runs two CSS
animations per block on a `scroll(self inline)` scroll timeline (`scroll-fade-reveal-s/e`, animating registered
custom properties that feed `mask-image`). In WKWebView these animations stay `running` forever after the reply
finishes, and WebKit re-resolves style for those elements on every rendering update, idle or scrolling. Every
code block a reply leaves in the transcript therefore adds per-frame style work to the whole window, which PDF
scrolling (and its tile updates) pays for. This matches "lag starts after the Agent replies and stays".

## Evidence (macOS 26 arm64, `pnpm tauri dev`, attention.pdf + Pi agent reply with code/tables/LaTeX)
Probe: programmatic PDF scroll 240 frames; per frame, forced `getComputedStyle`+`offsetHeight` at rAF start
measures the style/layout work pending that frame. Full JSON: `logs/probe-runs.jsonl`.

| Transcript | Mode | running animations | forced style/frame mean (ms) |
|---|---|---|---|
| real (4 code blocks) | PDF scroll | 8 | 0.73 |
| real | idle | 8 | 1.95 |
| real | scroll-fade animation disabled | 0 | 0.06 |
| real | Agent viewport hidden | - | 0.06 |
| inflated x20 (23.6k nodes) | PDF scroll, before fix | 169 | 5.28 |
| inflated x20 | idle, before fix | 169 | 6.13 |
| inflated x20 | PDF scroll, **after fix** | 1 | 0.25 |
| inflated x20 | idle, **after fix** | 1 | 0.06 |

Ruled out on this build: `content-visibility` (0 elements computed `auto` in transcript), `:has()` rules
(removing all 104 at runtime: 0.62 vs 0.73 ms), `.scrolling` class churn (no change).

## Change
`src/index.css` (+16): inside `[data-slot="message-scroller-viewport"]`, `.scroll-fade/-x/-y` get
`animation: none; --scroll-fade-mask: none;`. Upstream `ui/code-block.tsx` is untouched. Visual effect: transcript
code blocks lose the horizontal edge fade hint; content and horizontal scrolling unchanged
(`screenshots/after-agent-code-block-render.png`).

## Gates
See `logs/gates.txt`: biome PASS, lint:ts exit 0 (pre-existing warnings only), pre-commit PASS. typecheck/deps/Rust/
bindings not applicable (CSS only). Live HMR re-measure PASS.

## Not verified
- rAF frame deltas stayed ~16.7 ms here (60 Hz VM, fast M-series); the user-visible stutter on 120 Hz ProMotion
  laptops with long sessions is inferred from the 5-6 ms/frame style cost, not observed.
- No Safari Web Inspector Timeline capture; numbers come from the in-page probe (`logs/perf-probe-1316.ts.txt`,
  local only, not committed).
- Windows/Chromium (#1258) not tested.
