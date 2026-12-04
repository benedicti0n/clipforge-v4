CLIPFORGE_PROMPT_BEGIN phase=3 id=P3

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 2 was reviewed and **accepted**
(great M1 numbers: Base-Metal 25.5× realtime, 1.88× over CPU; clean wrapper design). This is
**Phase 3 — Clips JSON via OpenRouter (F3.1–F3.11)**.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`.
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete or move Ashesh's own files to free disk space.** Only clean up files you created. Disk ≈ 1.2 GB free.
- **`git pull` first**: Claude added `resources/prompts/{short,medium,long}-v1.md`, `contract.md` and a README
  (commit `5c321a8`). Use those files as-is. Do not rewrite their text.
- All `@remotion/*` packages stay at **4.0.548** exact.

## Answers to your Phase 2 questions
1. Start/Cancel placement: **no follow-up now**. Leave it; Phase 7 polish may revisit.
2. TXT/SRT save dialog: **yes**, add a small injected-dialog test (same pattern as the folder picker).
3. whisper.cpp size: remove only `userData/whisper.cpp/.git` (if present), then re-run a Tiny transcription to prove
   nothing broke. Keep `build/` intact (whisper-cli links its dylibs from there). Report space recovered.

## Phase 3 scope — Clips JSON
Read `docs/FEATURES.md` F3.x, `docs/ARCHITECTURE.md` §6 and §7, and `resources/prompts/README.md`.
Layout follows the v3 Clips JSON screenshot: left "Configuration" column, right response panel, bottom toolbar.

### F3.1 API keys
- Section "API Key": select (key name + `••••last4`), **Add** (dialog: name + key, validated `sk-or-` prefix but allow
  others with a warning), delete (trash), **Test** (calls `GET https://openrouter.ai/api/v1/key` with the key; show
  label, usage, limit/remaining if returned). Uses the existing SecretStore; key value never reaches the renderer.
- If env var `OPENROUTER_API_KEY` exists when the app starts and no key is stored, offer "Import from environment"
  (one click, stored encrypted, named "env").

### F3.2 Models
- `GET https://openrouter.ai/api/v1/models` (no key needed), cached 24 h in `userData/cache/openrouter-models.json`,
  "Refresh" button. Parse defensively with zod (`.passthrough()`; unknown fields allowed).
- Model combobox with search (id + name), favorites (star; persisted), sort by name/price/context. Under it, v3-style
  info line: `$X/million in, $Y/million out • 1,000,000 ctx • max out N` (prices from `pricing.prompt`/`completion`,
  which are per-token strings → ×1e6). Show a "JSON mode" tag if `supported_parameters` includes `response_format`
  or `structured_outputs`.
- No model is hard-coded as default; remember the last used model in settings.

### F3.3–F3.5 Prompt library
- Load built-ins from `resources/prompts/*.md` (front matter: id, name, bucket, version). Ship them as
  extraResources-ready (read via a resources path helper that works in dev and packaged builds).
- "Prompt Version" select (v1 … latest per bucket; "(Latest)" suffix like v3) and "Prompt Genre" select =
  bucket: **Short (2–5 min) · Medium (5–10 min) · Long (10+ min)**.
- Custom prompts: **Custom** button → duplicate current prompt into an editor (monospace textarea, like v3's
  "Custom Prompt (saved)"), save to `userData/prompts/custom/ID.md` with front matter; edit, rename, delete, import
  `.md`/`.txt`. Built-ins are read-only (duplicate to edit).
- **`contract.md` is always appended** after the selected prompt with a blank line. It is never shown as editable; show
  a collapsed read-only "Output contract (always appended)" box.
- Variables: replace `{{videoTitle}}` (YouTube title or file name), `{{videoDuration}}` (h:mm:ss), `{{language}}`
  (detected or chosen), `{{maxClips}}` ("Max clips" number input, default short 10 / medium 8 / long 5).

### F3.6 Request building + estimate
- Messages: `system` = prompt + contract (variables filled). `user` = "Transcript (timestamps are
  HH:MM:SS,mmm):" followed by **compact lines** from the transcript segments, one per line:
  `[HH:MM:SS,mmm --> HH:MM:SS,mmm] text` (fewer tokens than SRT: no index or blank lines).
- Estimate tokens as `chars / 3.5` for input; show input tokens, estimated cost (input + an output allowance of
  `min(model max_completion_tokens, 32k)`), and a red warning if input > 90% of `context_length`. Don't block sending.
- `max_tokens` = model's `top_provider.max_completion_tokens` if present, else 32,000.
- `temperature` 0.4. No `response_format` (the contract is a bare array; strict structured outputs need an object
  root). Send `usage: { include: true }` so OpenRouter returns cost.

### F3.7 Send + stream
- **Send to MODEL NAME** accent button (v3 bottom-left). POST `https://openrouter.ai/api/v1/chat/completions` with
  `stream: true`, headers `Authorization: Bearer KEY`, `Content-Type: application/json`, `X-Title: ClipForge`.
  Runs in main as a (non-heavy) Job; cancel aborts the fetch.
- SSE parser (pure, unit tested): handle `data:` lines, `[DONE]`, comment lines like `: OPENROUTER PROCESSING`,
  chunks split mid-line, `delta.content`, `delta.reasoning` (show reasoning collapsed, not part of the JSON),
  `finish_reason`, a final chunk with `usage`, and mid-stream `error` objects.
- Right panel header "›_ Response" (not "Gemini Response"), streams text live in monospace; after the stream ends it
  switches to the clips table (toggle "Raw / Clips").
- Errors mapped to clear messages: 401 bad key, 402 out of credits, 403 moderation, 408/429 rate-limited (auto-retry
  once after `retry-after`, max 30 s), 5xx provider error, network down.
- Save every run to `project/llm/runs/RUN_ID.json`: model, prompt id/version, bucket, maxClips, request size,
  estimated vs actual tokens, cost, duration, finish_reason, raw response text, validation result.

### F3.8 Parse, validate, repair (the important part)
Pure module `src/shared/clips/parse.ts` + `validate.ts`, heavily unit tested:
1. Strip code fences and any text before the first `[` / after the last `]`.
2. `JSON.parse`; on failure `jsonrepair` (add `jsonrepair`, exact version). This must accept the original brief's
   sample **with the trailing comma** after `viewerValue` (make it a fixture).
3. If `finish_reason === 'length'` (truncated), repair and **drop the last incomplete item**, add a run warning
   "Response was cut off; N complete clips kept", and offer **Continue** (sends the conversation back with
   "Continue the JSON array from where you stopped; output only the remaining items as a JSON array" and merges).
4. zod schema with exactly the 9 contract keys (`.strict()` on output; on input tolerate extra keys but drop them
   with a warning). Coerce numeric strings for scores; clamp nothing silently: out-of-range → warning.
5. Semantic checks per ARCHITECTURE §6: start < end; within source duration; `totalDuration` matches (±1 s) else
   recompute + warn; bucket length rules (short 2–5, medium 5–10, long ≥ 10 min; ±10 s tolerance) → warn; overlaps
   between clips → warn; scores 1–10 integers.
6. **Exact transcript text + boundary snapping (decision taken on Ashesh's behalf; keep it):** snap `startTime` to the
   start of the nearest word at/after it (within 1.5 s) and `endTime` to the end of the nearest word at/before it
   (within 1.5 s) using `words.json`; then **replace `transcriptionPart` with the exact transcript words in that
   range**. Compute the token-overlap ratio between the LLM's text and the exact text first; if < 0.6 add the warning
   "LLM text didn't match the transcript (possibly wrong timestamps)". Keep the LLM's original text and original
   times in `clips.meta.json` for review. This guarantees the field is truly verbatim, as the contract demands.
7. Whole-response failure (no array) → show the parse error with the raw text and **Retry with fix-up** (sends the raw
   response + the error list back to the same model once, asking for the corrected array only).
8. Save `project/clips/clips.json` = **only the 9-key contract array** (pretty-printed, no trailing commas) and
   `project/clips/clips.meta.json` = `{ runId, items: [{ id, index, selected, warnings, original: { startTime,
   endTime, transcriptionPart } }] }`. Mark step `clips` = done when ≥ 1 valid clip exists (unlock Clip Studio).

### F3.9 Clips table
- Columns: ☐ select, #, start–end (h:mm:ss), duration, topic, virality, value, type, viewer value (truncated with
  tooltip), warnings (amber icon with list). Sort by any column; filter by type, min scores, bucket-fit; select all /
  none / "top N".
- Row click opens a side panel with the full exact transcript text, original LLM text (diff-highlight optional), and
  editable start/end (re-snap + recompute duration + re-extract text on save), topic, contentType, viewerValue,
  scores. Edits write both files.
- Keyboard: ↑/↓ to move, space to toggle select.

### F3.10–F3.11 Toolbar, transcript drawer, history
- Bottom toolbar (v3): **JSON** (download clips.json via save dialog), **Upload JSON** (same parse/validate pipeline,
  origin `uploaded`), **Remove** (red; deletes clips files, step back to ready, later steps re-locked),
  **→ Clip Studio** (accent).
- **View Transcript** button (top-right like v3): drawer with the virtualized transcript list from Phase 2 (reuse the
  component), clicking a line copies its timestamp.
- Run history dropdown: list runs (time, model, bucket, prompt version, cost, clip count); switching runs loads that
  run's validated clips (asks nothing; just switches and saves as current).

## Testing (unattended, low disk)
- **Unit tests (most important):** SSE parser (split chunks, comments, usage chunk, error chunk), fence/prose stripping,
  trailing-comma sample from the brief, truncated array recovery, zod schema (extra keys, string scores),
  each semantic check, snapping + exact-text replacement on a words fixture, overlap ratio, cost/token math,
  prompt variable filling, front-matter loader, custom prompt CRUD, run history store.
- **Live OpenRouter test only if a key is available** (stored key or `OPENROUTER_API_KEY`). If one is available, pick
  the **cheapest** model from the live list that has context ≥ 128k and prompt price ≤ $0.50/M, send the Phase 2
  test transcript (re-transcribe the 1:57 test video with Tiny in a test project) using the **short** bucket with
  maxClips 3 (it may return 0 clips since the video is under 2 min; that's fine, it proves the pipeline), and report
  cost, latency, tokens. **Cap spend: one request, plus at most one fix-up.**
- **If no key is available**, run an end-to-end test against a local fake OpenRouter server (a tiny node http server in
  `tests/helpers/fake-openrouter.ts` serving `/api/v1/models`, `/api/v1/key`, and streaming `/chat/completions` from
  recorded fixtures, including a truncated response and a 429). Make the base URL injectable via a dev-only setting /
  env `CLIPFORGE_OPENROUTER_BASE_URL`. Also call the real public `/api/v1/models` endpoint once to verify parsing.
- Delete test projects afterwards; report free disk.

## Acceptance checklist (Claude verifies)
- [ ] Phase 2 question items done (dialog test, `.git` prune + Tiny re-run).
- [ ] Keys: add/select/delete/test, encrypted, never in renderer; env import.
- [ ] Live model list with prices/context, favorites, cache + refresh.
- [ ] Built-in Bible prompts load from `resources/prompts`; custom prompt CRUD; contract always appended.
- [ ] Streaming response shown live; cancel works; errors mapped.
- [ ] Parser accepts the trailing-comma sample, recovers truncated output, rejects garbage with clear errors;
      fix-up retry and Continue work (fake server or live).
- [ ] Snapping + exact `transcriptionPart`; `clips.json` has exactly the 9 keys; meta file holds originals/warnings.
- [ ] Clips table sort/filter/select/edit; JSON download/upload/remove; transcript drawer; run history.
- [ ] Clips step → done unlocks Clip Studio.
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_3.md`; add `P3` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F3.x; push to `main`; tag `phase-3-done`; push the tag.
3. Write `docs/reports/PHASE_3_REPORT.md` (HANDOFF template, all commit hashes, whether the live or fake-server path
   was used, cost/latency if live). Commit, push. Update `handoff-state.json` (`lastReportPhase: 3`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=3`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P4` (or `id=P3-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P3