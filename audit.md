# Audit — #1260

## Scope check
- Only the ten files listed in `logs/commit.txt`; single linear commit on top of upstream/main.
- No `feat/*`, `fix/*` or upstream PR touched; no bindings change (no `#[tauri::command]` / event type touched).
- New tests were local-only and removed before commit; only existing count assertions changed.

## Security / permissions
- `paper_export` is `vault:read` + `online`: `ResearchOperation::authorize` denies it without the online grant and `tools_list` hides it (verified: `permission_denied`, translator not contacted).
- MCP cannot write files: `output` is absent from the schema (`additionalProperties:false` rejects it, verified); callers save via `file_write`, which keeps its own write grant.
- `paper import bib` stays CLI-only (no `tool`); the flag fixes its operation metadata.

## Behaviour parity with the old CLI path
- Same selection: repeated `--paper` deduped by path, all `--tag` must match (case-insensitive, now via shared `paper_has_all_tags`), default `bibtex`, empty selection → empty content without network.
- `--output` keeps temp-file + `persist_noclobber`, `already_exists` / exit Conflict.
- Difference: paper resolution uses core `paper::resolve_paper` (same as other shared tools) instead of the CLI resolver.

## Notes / residual risk
- Real translation-server not called (mock only); request shape `POST /export?format=...` with Zotero item JSON matches existing `export_records`.
- MCP output omits translator `filename`, as the issue asked.
- `openWorldHint: true` because the call leaves the machine.
