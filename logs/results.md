# Agentero #1332 — final macOS WKWebView runtime verification

- Baseline: `git checkout --detach 90c504b463d8a25eadeb52dd2e9257c43ac62227`.
- Started `pnpm tauri dev`; Vite served `http://localhost:1420/`. The desktop Rust crate unexpectedly started compiling, so the GUI used the existing `target/debug/agentero` debug host. No Rust changes between revisions (`git diff --name-only 90c504b46 c9dbcb54c -- src-tauri crates` was empty).
- Final: `git checkout --detach c9dbcb54cc4c5d38f137c043bb16e020eec70317`. Vite logged HMR/full page reloads for the changed modules at 09:09:56. Same macOS window and light theme. `git rev-parse HEAD` confirmed the final SHA; `git status --porcelain=v1 --branch` returned only `## HEAD (no branch)`.
- No `cargo clean` or dependency rebuild was requested. The unexpected crate build was paused (`kill -STOP 2218`) at ~0.5 GiB free, before any observed ENOSPC; ~1.0 GiB was free at completion. Vite and the cached host remained usable.

| Scenario | Result | Observation |
|---|---|---|
| Baseline launcher | Pass | Right launcher → Open local file showed a native macOS open sheet. |
| Final launcher / filtering | Pass | Same entry opened the inline tree without a native dialog; binary-only `data/` was absent. |
| Search in unloaded folder | Pass | `diff` initially showed no match, then surfaced `references/2024/diffusion-survey.pdf`. No `vault_tree_children` for that folder preceded the search. `reading-plan.md` narrowed to the note; a nonsense query showed “No matching files.” |
| Same-query async result / collapse | Pass | Control: `zzquickcollapse` settled with `notes/zzquickcollapse-visible.md` and indexed `references/2024/zzquickcollapse-unloaded.md` visible. Timed run: from a selected no-match query, `python3 tmp/1332-final/logs/fast-collapse.py 766 460 70` pasted the same search and clicked the immediate `notes` row before the 150 ms wiki debounce. Native paste and click were posted 75.26 ms apart (`async-timing.log`). After the indexed result appeared, `notes` stayed collapsed and its child remained hidden; compare `1332-async-control.png` and `1332-async-collapsed.png`. No synthetic results or app instrumentation. The two test files were removed. |
| cmdk suppression and URL control | Pass | For `diff`, Enter from the input and clicking below it did not open a result. The tree remained visible. For `https://example.org`, the “Open web address” option still appeared. |
| Lazy expansion | Pass | In browse mode, `references/2024` was a collapsed shell. Right exposed its children, including the PDF; logs show successful `vault_tree_children` for `references/2024` at 09:12:46 and for its `translations` subfolder at 09:12:50. |
| Keyboard and same-tab previews | Pass | Up/Down moved the row focus; Right entered/expanded and Left collapsed/moved to parent. Enter on focused `reading-plan.md` rendered “Reading plan”; clicking the PDF rendered “Diffusion Survey”; clicking HTML rendered “Saved web clip” / “Hello from vault.” The launcher was replaced in the right sidebar and the central Library stayed open. |
| Paper titles and translation filtering | Pass | Paper PDF and `NOTES.md` showed “Attention Is All You Need.” Both generated names existed on disk but were absent in the expanded paper translations folder; AX identified the visible, title-labeled row as `papers/1706.03762/translations/ordinary.pdf`. Outside `papers/`, `references/2024/translations/translated.pdf` remained visible. |
| Minimum-width rail | Pass | Dragging the divider to its limit left one usable column. Expanded `web` and opened `clip.html` at that width. |
| Regression: empty vault / toggle | Pass | After moving auto-seeded `.agents/` and `AGENTS.md` out of the disposable vault, showed “No files to open in this vault.” Clicking the card again hid the panel. |
| Windows / Drive / UNC | Skipped | Out of scope. |

`tauri-dev.log` contains Vite reload/build output; `cached-native-host.log` contains boot and lazy directory events. `ffprobe` measured the saved demo at 17.53 s.
