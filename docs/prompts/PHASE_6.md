CLIPFORGE_PROMPT_BEGIN phase=6 id=P6

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 5 was reviewed and **accepted**
(VideoToolbox export, measured concurrency, ffprobe verification, clean cancel). This is
**Phase 6 — Humanized Captions (F5.1–F5.6)**, plus three Phase 5 follow-ups.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`.
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete, move or modify Ashesh's own files** (especially `uploaded_videos`). Only clean up what you created.
- All `@remotion/*` at **4.0.548 exact**.
- **`git pull` first.** Claude added `resources/prompts/captions-v1.md` (commit `89ae297`). Use its text as-is.
  **Before anything else**, make the Phase 3 clip-prompt loader ignore files whose front matter has `kind: captions`
  (it expects a `bucket`), add a test, and confirm the Clips JSON step still loads its three built-ins.

## Phase 5 review follow-ups (one commit each, first)
- **R5.1 Captions too big in portrait.** In the 9:16 export, Bold Pop wraps "are the creator of" over three huge lines
  because `fontSize` is a % of output **height** (1920). Change caption font size (and stroke/shadow/box scaling) to a %
  of the **short side** of the output frame (`min(width, height)`), and re-tune the 6 presets so a 9:16 page of 4 words
  fits on 1–2 lines and 16:9 stays as it looks today. Same rule for text watermarks. Update tests and the mini previews.
- **R5.2 Bitrate.** Hardware exports are ~4.6× larger than software at similar quality (33.5 MiB vs 7.3 MiB for 30 s).
  Lower VideoToolbox targets to **8M for 1080×1920 / 1920×1080, 6M for 1080×1080 / 1080×1350, 5M for ≤ 720p**, and
  add a Settings "Export quality" select (Standard = those values, High = ×1.5). Re-measure one clip.
- **R5.3 Manifest watermark name** must be filled for every new export (test it).

## Phase 6 scope — Captions step
Read `docs/FEATURES.md` F5.x and `docs/ARCHITECTURE.md` §10 and `resources/prompts/captions-v1.md`.

### F5.1 Clip selection
- Left column: list of clips that have an export (from `exports.json`), checked by default; clips without an export are
  listed greyed with "Not exported yet" (still selectable, captions don't need the video). Thumbnail, #, topic,
  duration, "Captions ✓" badge when generated.

### F5.2–F5.4 Options
- Platforms (checkboxes, all on by default): **YouTube** (title + description), **Instagram**, **TikTok**,
  **LinkedIn**, **X**.
- Tone: Casual (default) · Professional · Bold · Educational · Funny.
- Hashtag count (0–10, default 5), CTA on/off (default on → "end with a natural call to action to follow or watch the
  full episode"; off → "don't add a call to action"), Emojis: None · Light (default: "at most 2 emojis per caption,
  only where natural") · None means "no emojis".
- Language: default = transcript language; selectable.
- Extra instructions (free text, optional; e.g. creator handle or links). Persist options in settings.
- **Model**: reuse the Phase 3 model picker component with its own remembered model (`captionsModel`). Reuse keys.
- Fill `captions-v1.md` variables: `{{language}}`, `{{tone}}`, `{{emojiRule}}`, `{{ctaRule}}`, `{{hashtagCount}}`,
  `{{platforms}}` (comma list of keys), `{{extraInstructions}}` (empty string when none).
- User message per clip: video title, channel (if YouTube), clip topic, viewerValue, contentType, virality/value
  scores, duration, and the exact `transcriptionPart` (if over 12,000 characters keep the first 8,000 and last
  3,000 with "[…]" between).

### Generation
- One OpenRouter request per clip (non-streamed is fine; stream if simpler to reuse), at most **2 in parallel**
  (non-heavy jobs), with cancel. `temperature` 0.8.
- If the model's `supported_parameters` includes `structured_outputs` / `response_format`, send
  `response_format: { type: 'json_schema', json_schema: { name: 'captions', strict: true, schema } }` built for the
  requested platforms (object root, so strict mode works) with `provider: { require_parameters: true }`. Otherwise
  prompt-only. Parse with the Phase 3 robust parser in object mode; validate with zod.
- **Humanizer post-check** (pure, unit tested): detect em/en dashes, every banned phrase from the prompt (case-
  insensitive, word-boundary), more than the allowed emoji count, hashtags count mismatch, and platform limits
  (YouTube title ≤ 70 hard 100, X ≤ 270, TikTok caption ≤ 300 + hashtags ≤ 2,200 total, Instagram ≤ 2,200, LinkedIn
  ≤ 3,000). If violations exist, **automatically send one rewrite request** to the same model listing the exact
  violations and asking for the corrected JSON only. After that, apply safe deterministic fixes (replace " — "/" – "
  with ", " or ". " sensibly, trim hashtags to the count) and keep any remaining issues as warnings on the card.
- Save `project/captions/CLIP_ID.json` = `{ current: {...platforms}, options, model, usage, cost, warnings,
  history: [previous versions with timestamps] }`.

### F5.5 Results UI
- Right side: one card per clip with platform tabs; each field is an editable textarea with a live character counter
  (green / amber near limit / red over), **Copy** per field, **Copy all** per platform (caption + hashtags joined the
  way the platform expects), **Regenerate** per platform (sends only that platform; others untouched), "History"
  dropdown to restore an earlier version. Warnings shown as amber chips.
- Edits autosave (debounced) to the captions JSON.

### F5.6 Files
- For each clip that has an export, write `outputDir/PROJECT_SLUG/NN-topic-slug.captions.md` next to the MP4 (same
  basename) with a section per platform, ready to paste. Rewrite it on every save. Add `captionsPath` to that clip's
  record in `exports.json` (schema-additive, old manifests still parse).
- Clips without an export: write into `project/captions/CLIP_ID.captions.md` only.
- Step `captions` = `done` when at least one clip has saved captions. "Open output folder" button.

## Testing (unattended)
- No OpenRouter key exists on this Mac unless `OPENROUTER_API_KEY` is set. If a key exists: run **one** real request
  with the cheapest model ≥ 32k context and prompt price ≤ $0.50/M for one clip, all 5 platforms; report cost/latency and
  paste the generated captions in the report. Otherwise extend the fake OpenRouter server with captions fixtures:
  a clean response, one with em dashes + banned phrases (must trigger exactly one rewrite), one with a structured-output
  response, and a malformed one.
- E2E with the 1:57 test video: Tiny transcript, `studio-clips.json`, export **one** 16:9 clip (to keep disk use low),
  generate captions for it and for one non-exported clip, edit a field, regenerate one platform, restore from history,
  verify the `.captions.md` next to the MP4 and `captionsPath` in the manifest.
- R5.1: re-export the 9:16 Bold Pop clip and commit one frame (`docs/reports/phase-6/portrait-bold-pop.jpg`, ≤ 120 KB)
  showing 1–2 lines. R5.2: report new size/time for the same clip.
- Unit tests: captions prompt variable filling, transcript truncation, JSON schema builder per platform set, object-mode
  parse, humanizer checks (each rule), deterministic fixes, char limits, markdown writer, manifest captionsPath,
  loader ignoring `kind: captions`, R5.1 sizing math, R5.2 bitrate table, R5.3.
- Delete the test project and outputs afterwards; report free disk.

## Acceptance checklist (Claude verifies)
- [ ] Clip-prompt loader ignores the captions prompt; Clips JSON still works.
- [ ] R5.1 portrait captions fit (frame committed); R5.2 smaller files with quality setting; R5.3 manifest name.
- [ ] Options, model picker and prompt variables as specified; settings persist.
- [ ] Structured outputs used when supported; prompt-only otherwise; robust parse.
- [ ] Humanizer post-check + one automatic rewrite + deterministic fixes; no em dashes in saved output.
- [ ] Editable results with counters, copy, regenerate per platform, history.
- [ ] `.captions.md` next to exported MP4s; `captionsPath` in manifest; step done.
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_6.md`; add `P6` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F5.x / R5.x; push to `main`; tag `phase-6-done`; push the tag.
3. Write `docs/reports/PHASE_6_REPORT.md` (HANDOFF template, all commit hashes, live or fake path, sample captions).
   Commit, push. Update `handoff-state.json` (`lastReportPhase: 6`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=6`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P7` (or `id=P6-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P6
