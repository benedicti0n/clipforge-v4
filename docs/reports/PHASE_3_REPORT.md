CLIPFORGE_REPORT phase=3

## Summary

Phase 3 delivers the complete **Clips JSON** step. The app stores OpenRouter keys encrypted, loads the live model list
with 24-hour caching, favorites and price/context info, ships the three v1 Bible prompts plus the fixed contract, and
supports custom prompt create/duplicate/rename/import/delete. Sending streams the model response live with cancel;
responses are parsed defensively (`jsonrepair`, fences/prose stripping), validated against the nine-key contract,
semantically checked, word-snapped against `words.json`, and stored with originals/warnings in `clips.meta.json`.
The clips table sorts, filters, selects, edits (with re-snap), exports/uploads/removes JSON, opens a virtualized
transcript drawer, and switches between saved runs. The Clips step unlocks Clip Studio when a valid clip exists.
Phase 2 follow-ups are also done: the injected TXT/SRT save-dialog test, the whisper.cpp `.git` prune, and a fresh
Tiny Metal run. Final checks: **209 tests passing across 30 files**, typecheck/lint/build green.

## Phase 2 follow-up items

- **TXT/SRT save dialog test** — done in `fb2c15f` (`tests/export-save.test.ts`) with an injected fake dialog; covers
  saved, cancelled and null-path cases without touching the native dialog.
- **whisper.cpp size** — removed only `userData/whisper.cpp/.git` (**54 MB recovered**), kept `build/` and the dylibs.
  Re-ran Tiny on the Phase 2 test clip: **3.642 s whisper wall**, **32.15× realtime**, Metal embedded-library line
  present; nothing broke.
- **Start/Cancel placement** — left unchanged as instructed.

## Implemented (by feature ID)

- **F3.1 API keys — done.** Named keys with `••••last4` selection, add dialog (`sk-or-` hint but non-blocking), delete,
  and **Test** via `GET /key` (label, usage, limit/remaining). Values are stored with macOS `safeStorage` and never
  returned to the renderer after saving. If `OPENROUTER_API_KEY` is present and no key is stored, **Import from
  environment** stores it encrypted as `env`.
- **F3.2 Models — done.** Live `GET /models`, defensively parsed with zod `.passthrough()`, cached 24 h at
  `userData/cache/openrouter-models.json`, manual refresh. Combobox searches id + name, stars favorites (persisted in
  settings), sorts by name/price/context, shows per-million input/output prices, context, max output and a JSON-mode
  badge. The last used model is saved in settings.
- **F3.3 Prompt library — done.** Built-ins loaded from `resources/prompts/{short,medium,long}-v1.md` with front
  matter; version select shows `(Latest)`; genre select maps to short/medium/long. Custom prompts can be duplicated
  from a built-in, edited/renamed, imported from `.md`/`.txt`, and deleted. Built-ins are read-only. Files live in
  `userData/prompts/custom/<id>.md`.
- **F3.4 Fixed contract — done.** `contract.md` is always appended after the selected prompt with a blank line and is
  shown only as a collapsed read-only box. `resources/prompts` is kept verbatim (added to `.prettierignore`).
- **F3.5 Bucket + max clips — done.** Short/medium/long selector with default max clips 10/8/5 and an editable number.
- **F3.6 Estimate — done.** Input tokens = request chars / 3.5; output allowance = `min(max_completion_tokens, 32k)`;
  shows tokens and estimated cost and warns above 90% of context without blocking send.
- **F3.7 Send + stream — done.** Accent **Send to MODEL** button posts a streaming `chat/completions` request with
  `usage: { include: true }`, `temperature 0.4`, `max_tokens` from the model (fallback 32k), and `X-Title: ClipForge`.
  The SSE parser handles split chunks, comments, `[DONE]`, content/reasoning deltas, usage and error chunks. Live raw
  text is shown in the `›_ Response` panel; Cancel aborts the request. 401/402/403/408/429/5xx/network errors are
  mapped to clear messages; 408/429 retry once using `Retry-After` (capped at 30 s).
- **F3.8 Parse / validate / repair / snap — done.** Fences and prose are stripped; `JSON.parse` falls back to
  `jsonrepair` (trailing-comma fixture included); truncated output drops the incomplete last item and offers
  **Continue**; exact nine-key zod validation drops extra keys with a warning and coerces numeric scores; semantic
  checks cover order, source duration, totalDuration mismatch, bucket length, score range and overlaps. Start/end snap
  to nearby words (±1.5 s) and `transcriptionPart` is replaced with the exact words in range; token overlap < 0.6 adds
  the mismatch warning. Originals and warnings stay in `clips.meta.json`. Whole-response failures keep the raw text
  and offer **Retry with fix-up** (one request to the same model).
- **F3.9 Clips table — done.** Index, start–end, duration, topic, virality, value, type, viewer value, warnings and
  selection; sort chips for every column; type/min-score/bucket-fit filters; All/None/Top 5; keyboard ↑/↓ + space.
  Row click opens a right-side edit panel with full exact text, the original model output, and editable times/topic/
  type/viewer value/scores; saving re-snaps and rewrites both files.
- **F3.10 Toolbar + transcript drawer — done.** JSON download through the shared save-dialog helper, Upload JSON
  through the same validation pipeline with origin `uploaded`, red Remove (deletes clips files, sets Clips back to
  ready and re-locks Studio/Captions), and **View Transcript** with the virtualized Phase 2 list and click-to-copy.
- **F3.11 Run history — done.** Every run is written to `project/llm/runs/<id>.json` with model, prompt id/version,
  bucket, max clips, request size, estimated/actual tokens, cost, duration, finish reason, raw text and validation
  result. The dropdown lists time/model/bucket/clip count/cost; switching loads that run as the current clips.
- **Phase 2 follow-ups** — see above.

## Not done / partially done

- **No live OpenRouter key was available.** The end-to-end path therefore used the local fake OpenRouter server
  (`CLIPFORGE_OPENROUTER_BASE_URL` + fake key). The real public `GET /models` endpoint was called once to verify
  parsing (**HTTP 200, 474 models**); no real chat request, real spend or real network latency was measured.
- The native macOS save dialog for clips JSON was not driven by automation; the export builder and the shared
  save-dialog helper are unit tested, and the clip JSON file was verified on disk.
- A failed run is saved on disk immediately, but the run-history dropdown refreshes on the next successful run or step
  reload; the failed run's raw text and fix-up button are available right away.
- The fake-model cache file produced during testing was deleted afterwards so the app fetches the real list next launch.
- Only `tiny`/`base`-class hardware timings exist; no heavy local operation is part of this phase.

## Commits

| Hash (short) | Message |
|---|---|
| `6d52345` | chore: save Phase 3 prompt and mark P3 executed |
| `fb2c15f` | test(transcription): cover save dialog with an injected fake |
| `de019bc` | feat(clips): OpenRouter streaming, prompt library, validation and run storage (F3.1–F3.8, F3.11) |
| `c9c863c` | feat(clips): clips configuration, live response table, edits, transcript drawer and JSON tools (F3.9–F3.11) |
| `a680e78` | docs(clips): mark Phase 3 features complete and document the step (F3.1–F3.11) |
| `1c44119` | test(clips): cover 402/403/5xx and network error mapping (F3.7) |

Tag: `phase-3-done` → `1c44119d5f4c7ef1f5ab84705b427f0da3e32578ff3f44f92bfe803944dbb5c5`

The report/state commit follows.

## Files changed (key ones)

- `src/shared/clips/schema.ts` — clip contract/input, meta, run, prompt, model, stream, estimate schemas.
- `src/shared/clips/parse.ts`, `validate.ts`, `tokens.ts` — fence/prose stripping, JSON repair, truncation recovery,
  nine-key validation, semantic checks, word snapping, exact text, cost math.
- `src/shared/openrouter/sse.ts` — incremental SSE parser.
- `src/shared/prompts/frontmatter.ts` — front matter, variables, duration formatting, contract composition.
- `src/main/services/openrouter/index.ts` — 24 h model cache, defensive parsing, key test, streaming/errors/retry.
- `src/main/services/prompt-store.ts` — built-in/custom prompt loading, CRUD, import, contract.
- `src/main/services/clips/index.ts` — request prep, jobs, SSE event forwarding, save/validate/snap, fix-up/continue,
  selection/edit/upload/remove/export, run history.
- `src/renderer/src/steps/clips/ClipsStep.tsx`, `ClipsResponse.tsx` — configuration column, response panel, table,
  side editor, transcript drawer, toolbar.
- `src/renderer/src/stores/app-store.ts` — Phase 3 state/actions and clips stream events.
- `src/shared/ipc-contract.ts`, `ipc-api.ts`, `ipc-channels.ts`, `src/preload/index.ts`, `src/main/ipc/index.ts` —
  typed, zod-validated clips/openrouter/prompt IPC.
- `resources/prompts/` — used as-is; no text changes.
- Tests: `clips-parse`, `clips-validate`, `clips-tokens`, `sse`, `prompts`, `openrouter-client`, `clips-service`,
  `clips-e2e`, fake server helper, trailing-comma fixture, settings additions.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **209 passed / 0 failed across 30 files** ·
  `npm run build` pass (main/preload/renderer; renderer JS 1,737.33 kB, CSS 81.27 kB).
- **Real model list:** `GET https://openrouter.ai/api/v1/models` → HTTP 200, **474 models in 221 ms**; in-app parsing
  produced the expected ids/names/context/prices/JSON-mode flags. No key is needed for this endpoint.
- **Automated fake-server E2E:** `tests/clips-e2e.test.ts` starts the local OpenRouter-compatible server, runs
  `ClipsService.start` through the real `JobManager`/`OpenRouterClient`, and asserts: streamed completion, word
  snapping (`00:00:02,200`–`00:01:49,900`), exact `transcriptionPart`, **exactly the nine contract keys**, step
  `done`, run file, and originals in meta. A second test forces a bad response, verifies the failed run is saved with
  `parseError`, then verifies `fixupRun` recovers and writes one clip.
- **Manual app E2E (fake server, `npm run dev`):**
  - Imported the environment key; **Test** showed `Fake env key · $0.000 used / $5.00 limit · $5.00 remaining`.
    Added a second key, switched active, deleted it; the original key remained.
  - Loaded 3 fake models; selected models, starred `fake/cheap` (persisted), refreshed the list.
  - Sent to Fake Cheap Model: live raw panel, completion in ~0.5 s (fake chunks), 1 clip; `clips.json` had the nine
    keys in order and meta stored the LLM original + warnings.
  - Edited the clip, saved, reopened: topic/scores persisted and the row re-rendered; selected/deselected rows,
    All/None/Top 5, type/score/bucket filters, sort chips (including Topic/Viewer).
  - Side editor showed exact transcript text and collapsed original output; **View Transcript** rendered 23 virtual
    lines and copied `[00:00–00:06] …` to the clipboard.
  - Duplicated a built-in into a custom prompt, renamed it, imported an `.md` prompt, deleted the custom prompt.
  - Fake Bad JSON → failed run, raw text visible, `Retry with fix-up` → 1 clip. Fake Truncated → `length` warning,
    `Continue` → merged to 2 clips.
  - Uploaded an external `clips.json` (origin `Uploaded JSON`), switched to an older run, then **Remove** cleared the
    files, set Clips back to ready and re-locked Studio/Captions.
  - Clips done showed `3 of 5 steps complete` and **Continue to Clip Studio**.
- **Error mapping:** unit tests cover 401, 402, 403, 429 (one retry), 5xx, network unreachable; malformed model data
  and unexpected key data are rejected.
- **Phase 2 follow-up:** Tiny re-run **3.642 s / 32.15×** on the 1:57 clip, Metal embedded library line present;
  `.git` prune recovered **54 MB**; save-dialog test green.
- **Disk:** test project `DpSbzPaqAl` deleted through the app; `~/ClipForge/projects` is empty. Free disk is
  **963 MiB (93% used)**. The app data folder is ~30 GB, dominated by `uploaded_videos` (27 GB) from earlier usage;
  those user files were **not touched**. Tiny/Base models and the whisper.cpp build were kept.
- **Cleanup:** removed the fake secret, custom test prompts, fake favorites/last model and fake model cache created
  during testing.

## Known issues / risks

- Free disk is now **963 MiB**; the Doctor disk warning will stay. Earlier `uploaded_videos` (27 GB) are the main
  consumer and were deliberately left alone. Any large downloads or renders remain unsafe until disk is freed.
- No live OpenRouter request was made, so real provider latency, token accounting and billing are unverified.
- The native clips JSON save dialog and macOS clipboard permission prompts were not automated; the underlying content
  and shared save helper are tested.
- Failed-run history is refreshed lazily (next success or reload), as noted above.
- `resources/prompts` is added to `.prettierignore` so the vendored prompt text stays byte-stable.

## Decisions made (not in the docs)

- **Fake-server path** because no key is available; base URL is injectable only through
  `CLIPFORGE_OPENROUTER_BASE_URL`, and the normal default remains `https://openrouter.ai/api/v1`.
- **`clips.meta.json`** holds `{ runId, items: [{ id, index, selected, warnings, original }] }`; `clips.json` is only
  the nine-key array, matching the fixed contract.
- **`jsonrepair@3.15.0`** pinned exact for the repair path.
- **Prompt IDs** reuse the same id when editing a custom prompt; built-ins cannot be overwritten. Custom files live
  under `userData/prompts/custom/`.
- **Failed runs** are saved but do not change `project.clipsRunId`; the renderer keeps the new run id for fix-up.
- **Clip editor** is a right-side panel (not a centered modal) to match the "side panel" requirement.
- **Model defaults:** the last-used model comes from settings; with no saved model the first live model is selected
  (no model id is hard-coded).
- **`resources/prompts` exclusion** from Prettier keeps the Phase 3 prompt resources verbatim.
- **Cleanup:** the test project, fake secret/prompts/favorites and fake model cache were removed; user videos and
  Whisper artifacts were not.

## Questions for Claude

- None blocking. If you want a live smoke test in a later phase, provide `OPENROUTER_API_KEY`; the app will offer the
  encrypted import automatically. The fake-server path already exercises the full stream/parse/save pipeline.

## Dependency versions added

- `jsonrepair` **3.15.0** (exact)
- No `@remotion/*` changes; all remain **4.0.548** exact.
