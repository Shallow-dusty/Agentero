# #1260 final acceptance — MCP `paper_export` + `online` grant

- **code_sha**: `f3490924a98c64a6cd7ae6af50060a253c579695` (`feat/1260-mcp-paper-export`, parent `90c504b463d8a25eadeb52dd2e9257c43ac62227` = upstream/main base). Checked out detached in a separate worktree; code branch was not modified or pushed. SSH signature block present; not verified here (no allowedSignersFile). See `logs/commit.txt`.
- **Verdict**: **PASS** — no code bug found.
- **Machine**: Linux 6.8 x86_64, Ubuntu 22.04.5, 4 cores, rustc/cargo 1.100.1, Python 3.12 (`logs/env.txt`).
- **Translator**: real `https://translation-server.agentero.app` was reachable; the real end-to-end run and the demo use it. A second run uses a loopback mock translator to count translator calls.
- **Demo**: `videos/1260-demo.mp4` (19.3 s, 1600x1118): CLI BibTeX/RIS export, `--output` write and no-clobber refusal, MCP without `online` (hidden + `permission_denied`), MCP with `--allow online` (BibTeX, RIS), MCP `output` argument rejected. Terminal text of the same run: `logs/demo-run.log`.

## Commands and exit codes

| Command | Exit | Result | Log |
|---|---|---|---|
| `cargo test -p agentero-core -p agentero-mcp -p agentero-cli` | 0 | 1118 passed, 0 failed, 10 ignored | `logs/cargo-test.log` |
| `cargo clippy -p agentero-core -p agentero-mcp -p agentero-cli --all-targets -- -D warnings` | 0 | no warnings | `logs/clippy.log` |
| `cargo build -p agentero-cli` | 0 | binary used below | `logs/cargo-build-cli.log` |
| `python3 e2e.py --bin target/debug/agentero-cli --translator real` | 0 | 12/12 checks | `logs/e2e-real-translator.log` |
| `python3 e2e.py --bin ... --translator mock --mock-script mock_translator.py` | 0 | 12/12 checks | `logs/e2e-mock-translator.log` |
| `record.sh` (xterm + ffmpeg x11grab running `demo.sh`, real translator) | 0 | 8/8 checks | `logs/demo-run.log`, `videos/1260-demo.mp4` |

`e2e.py` is a black-box client of the built binary (scripts in `logs/scripts/`). It creates a temp Vault with an isolated HOME, seeds 3 catalog rows (2 tagged `survey`), then drives the CLI and a real `agentero mcp serve` stdio process over JSON-RPC.

## Checks (real translator)

| Check | Result |
|---|---|
| CLI `paper export --tag survey` → stdout BibTeX | exit 0, count 2, real BibTeX (`vaswani_attention_2017`, authors, DOI) |
| CLI `paper export --paper papers/he2016 --format ris` | exit 0, count 1, real RIS |
| CLI `--output refs.bib` | exit 0, file written (401 bytes), result has `path` and no `content` |
| CLI `--output` on existing file | exit 4, `already_exists`, original file unchanged |
| CLI empty selection (`--tag missing`) | exit 0, count 0, empty content |
| MCP, no grants | `paper_export` absent from `tools/list`; call returns `permission_denied` |
| MCP `--allow online`, `{"tag":["survey"]}` | listed; `format=bibtex`, count 2, no `path` field |
| MCP `--allow online`, `{"paper":[...],"format":"ris"}` | `format=ris`, count 1 |
| MCP `output` argument | `-32602` (`additionalProperties`); no file created in the Vault |
| MCP `format: csljson` | `-32602` (enum) |
| MCP blank tag `"  "` | `-32602` (new nonblank `pattern`) |
| MCP empty selection | count 0, empty content |

Mock run: translator got 6 POSTs, none for the denied MCP call or the empty selections.

## Observations (not bugs)

- CLI `--output` onto an existing file still calls the translator before the no-clobber check refuses the write (4th POST in the mock log). The existing file is never touched; only one wasted network call.

## Not covered

- No desktop UI change, so no screenshots. MCP over loopback HTTP transport and the desktop-embedded MCP host were not exercised (stdio only).
- BibLaTeX was covered only by the existing unit tests, not by the end-to-end runs.
- Windows/macOS were not run; this item has no platform-specific code.
