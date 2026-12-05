# #1260 MCP paper_export + online flag

- Issue: https://github.com/poco-ai/Agentero/issues/1260
- Code branch: `review/1260-mcp-paper-export` (based on upstream/main `90c504b46`)
- Code SHA: `1e123357c381e0abf1e5782b372c53f2860d7b69` — `feat(mcp): expose paper_export behind the online grant`
- Verdict: ready for owner review; no upstream PR opened.

## Changes
1. `cli.json`: `paper export` gets `tool: "paper_export"`, `online: true`, stability `stable`; its `output` arg is `decode: omit` (CLI-only). `paper import bib` gets `online: true`.
2. `mcp.json`: new `paper_export` tool — input `paper[]`, `tag[]`, `format` (bibtex|biblatex|ris, default bibtex), `vault`; no `output`; output `{format, content, count}`; readOnly, openWorld.
3. Core: `PaperExport` added to the tool registry and dispatched async via `catalog::export`, reusing `zotero::io::export_records`; empty selection skips the translator.
4. CLI: `paper export` now runs through the shared operation; `commands/export.rs` only writes `--output` (atomic, no-clobber, `already_exists` on conflict).
5. `protocol_tests.rs`: tool counts 15→16 (online) and 32→33 (all).
6. Docs: `usage/vault.mdx` notes export needs the online grant and returns content.

## Verification (all pass)
| Check | Result | Log |
|---|---|---|
| `cargo test -p agentero-core -p agentero-mcp -p agentero-cli` | 1075+13+10+6+4+10 passed, 0 failed | logs/cargo-test.log |
| `cargo clippy ... --all-targets -D warnings` | clean | logs/clippy.log |
| MCP end-to-end vs mock translator (local-only test) | denied w/o online, filters/formats OK, `output`/`csljson` rejected, empty → no translator call | logs/mcp-paper-export-e2e.log |
| CLI end-to-end vs mock translator (local-only test) | stdout, `--paper`/`--tag`/`--format`, `--output` write + no-clobber | logs/cli-paper-export-e2e.log |
| Operation metadata | `paper_export` / `paper.import.bib` requires_online=true | logs/core-online-flags.log |
| pre-commit (lint-staged/biome) | passed | — |

Local-only tests (not committed, per AGENTS.md) are kept as text in `logs/local-tests/`.
