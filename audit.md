# Self-audit: review/1316-pdf-scroll-lag @ 0d7e527ee

Scope: one commit, `src/index.css` +16 lines, Conventional Commit `fix(agent): ...`, `Refs #1316` (not `Fix`, so the issue
stays open until Aphelios confirms on a ProMotion Mac).

| Check | Result |
|---|---|
| Linear, based on upstream main 90c504b46, no rebase/amend/force | PASS |
| Only intended file changed; probe import in `src/main.tsx` reverted; probe lives in ignored `tmp/` | PASS |
| `src/components/ui/` upstream components untouched (AGENTS.md UI rule) | PASS |
| Selector scope: only the Agent transcript viewport (`conversation.tsx` is the sole `MessageScrollerViewport` user); composer attachments and settings code blocks keep the fade | PASS |
| Specificity: `[data-slot] :is(.x)` (0,2,0) beats the utility (0,1,0); confirmed live (animations 169 -> 1) | PASS |
| `--scroll-fade-mask: none` makes `mask-image: none`, so no full-opaque mask layer is left behind | PASS |
| RTL variant of scroll-fade-x only changes the gradient, covered by the same override | PASS |
| No i18n / IPC / Rust / dependency changes | PASS |
| No committed tests (AGENTS.md: CSS-only, no className-matching tests) | PASS |
| Docs: rationale kept as a comment next to the existing #702 Markdown perf note; no bug_fix doc needed | PASS |

Risks / follow-ups
- Product tradeoff: transcript code blocks lose the edge fade. If wanted back, a static (non-animated) end-edge fade
  is cheap, or re-enable only on Chromium.
- Same cost exists anywhere many `scroll-fade*` elements stay mounted; today only the transcript accumulates them.
- Frame drops not reproduced visually on this 60 Hz VM (see SUMMARY "Not verified").
