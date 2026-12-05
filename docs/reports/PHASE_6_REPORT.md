CLIPFORGE_REPORT phase=6

## Summary

Phase 6 adds the **Humanized Captions** step and completes the three Phase 5 follow-ups. Captions are generated per clip
through OpenRouter with the `captions-v1.md` prompt, structured JSON when the model supports it, robust object parsing,
zod validation, a deterministic humanizer, one automatic rewrite when rules are violated, safe dash/hashtag fixes, and
per-platform edits with history. Results are saved in `project/captions/CLIP_ID.json`, written as
`output/<project>/<NN>-topic.captions.md` next to exports (or inside the project for unexported clips), and
`captionsPath` is added to the export manifest. R5.1 sizes captions/watermarks from the short side, R5.2 lowers
VideoToolbox bitrates and adds an Export quality setting, and R5.3 fills the watermark name in new manifests. Final
checks: **264 tests across 38 files**, typecheck/lint/build green.

## Implemented (by feature ID)

- **F5.1 Clip selection — partial.** The left column lists every clip with thumbnail/duration, exported/not-exported
  state and a “Captions ✓” badge; clicking a clip selects it. The compact UI does **not** have the specified checked
  batch list / generate-selected control yet; generation is per current clip.
- **F5.2 Platforms — done.** YouTube, Instagram, TikTok, LinkedIn and X checkboxes, all on by default; persisted in
  settings. The response schema only includes requested platforms.
- **F5.3 Options — done.** Tone (casual/professional/bold/educational/funny), hashtag count 0–10, CTA on/off, emoji
  None/Light, language (default transcript), extra instructions, all persisted. Variables in `captions-v1.md` are filled
  exactly: `{{language}}`, `{{tone}}`, `{{emojiRule}}`, `{{ctaRule}}`, `{{hashtagCount}}`, `{{platforms}}`,
  `{{extraInstructions}}`.
- **F5.4 Model + humanizer — done.** Separate `captionsModel` setting with a model selector and Phase 3 keys. One
  non-streamed request per clip at temperature 0.8; models with `supportsJsonMode` receive an object-root
  `response_format: { type: 'json_schema' }` plus `provider.require_parameters`, others prompt-only. Parsing strips
  fences/prose, repairs JSON, and validates with zod. The humanizer checks em/en dashes, every banned phrase,
  emoji limits, hashtag counts, YouTube title length, X length/hashtag, TikTok 300 + 2,200 total, Instagram 2,200 and
  LinkedIn 3,000; one rewrite request lists exact violations; then dashes are replaced and hashtags trimmed. Remaining
  issues are saved as warnings.
- **F5.5 Results — mostly done.** One card per clip, platform tabs, editable textareas with live green/amber/red
  counters, warnings as amber chips, Copy all per platform, Regenerate all and Regenerate platform (other platforms
  preserved), History restore, and debounced autosave. **Copy per individual field is not implemented**; Copy all per
  platform is.
- **F5.6 Files/step — done.** `project/captions/CLIP_ID.json` holds current captions, options, model, usage, cost,
  warnings and history. Exported clips get `.captions.md` next to the MP4 (same basename) with a section per platform;
  unexported clips get `project/captions/CLIP_ID.captions.md`. `captionsPath` is added to the export manifest. Captions
  step becomes `done` after at least one save; Open output folder is in the header.
- **R5.1 Portrait sizing — done.** Caption font size is now a percentage of the short side (`min(width,height)`), and
  stroke/shadow/background box scaling uses the same unit; text watermarks do the same. A 9:16 Bold Pop frame with
  “are the creator of” is committed at `docs/reports/phase-6/portrait-bold-pop.jpg` and fits on **2 lines**.
- **R5.2 Bitrate/quality — done.** VideoToolbox targets are 8M for 1080×1920 / 1920×1080, 6M for 1080×1080 /
  1080×1350, 5M for ≤720p; Settings has Standard / High (×1.5). Re-exported the 9:16 clip: **23.5 MB in 20.52 s**
  (was 33.5 MiB / 30.48 s).
- **R5.3 Manifest name — done.** A new export with the “Corner Text” profile now records
  `watermarkProfileId: wm-…`, `watermarkName: "Corner Text"`; test added.
- **Clip prompt loader — done.** `kind: captions` is explicitly skipped by the clip prompt loader; Clips JSON still
  loads exactly three built-ins; test added.

## Not done / partially done

- **No live OpenRouter key.** Used a local fake server (`CLIPFORGE_OPENROUTER_BASE_URL`) with clean, violation-rewrite,
  structured-capable and malformed fixtures. No real captions cost/latency was measured.
- **F5.1 batch selection/generate-selected is missing**; selection is per clip.
- **Copy per field is missing**; only Copy all per platform.
- **Malformed captions E2E was not exercised**; parser rejection is unit tested.
- **Structured output is not proven against a live provider**; the fake model advertises `response_format` and the
  request shape is sent.
- Rewrite usage/cost is not added to the record (only the first request’s usage/cost is stored).
- The captions UI is compact and uses a simple model select, not the Phase 3 rich model picker component.

## Commits

| Hash (short) | Message |
|---|---|
| `af57d6d` | chore: save Phase 6 prompt and mark P6 executed |
| `c30f5a8` | feat(captions): humanized captions pipeline, UI and Phase 5 follow-ups (F5.1–F5.6, R5.1–R5.3) |
| `657b32e` | test(captions): cover humanizer, prompt parsing, sizing, bitrates and R5.3 (F5.1–F5.4, R5.1–R5.3) |
| `bff525a` | docs(captions): mark F5.1–F5.6 complete and add portrait caption frame (F5.1–F5.6, R5.1) |

Tag: `phase-6-done` → `bff525a8d0ae48395764fb30031b9620b9ca720e4da6600d5a63e2786235143f`

The report/state commit follows.

## Files changed (key ones)

- `src/shared/captions/schema.ts` — platforms/options/records/state.
- `src/shared/captions/prompt.ts` — variable filling, transcript truncation, strict object JSON schema, repair parser.
- `src/shared/captions/humanizer.ts` — banned phrase/dash/emoji/hashtag/platform-limit checks, safe fixes, markdown and
  clipboard formatting.
- `src/main/services/captions/index.ts` — generation job, structured/prompt-only requests, rewrite, record/history,
  markdown next to exports, manifest `captionsPath`, step done.
- `src/main/services/openrouter/index.ts` — non-streamed `completeChat` with `response_format`/provider and signal.
- `src/main/services/prompt-store.ts` — skips `kind: captions`; reads `captions-v1.md` as-is.
- `src/renderer/src/steps/captions/CaptionsStep.tsx` — clip list, options, model select, platform tabs, counters,
  copy/regenerate/history, warnings, output folder.
- `src/shared/schemas/settings.ts` — captions defaults plus `captionsModel`; `exportQuality`; `renderConcurrency` 6.
- `src/remotion/captions/CaptionPageView.tsx`, `src/shared/export.ts`, `src/shared/studio/player.ts` — short-side
  caption/watermark sizing, bitrate helper.
- `src/main/services/export/index.ts` — bitrate/quality, watermark names, `captionsPath`-compatible manifest.
- Tests: `captions.test.ts`, updated prompt/openrouter/settings/studio-service tests.
- Frame: `docs/reports/phase-6/portrait-bold-pop.jpg` (57 KB, 900 px wide, 2-line caption).

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **264 passed / 0 failed across 38 files** ·
  `npm run build` pass (renderer 2,856.61 kB, CSS 87.53 kB).
- **R5.1:** 9:16 Bold Pop export at 50% shows “are the creator of” on **2 lines**; frame committed (57 KB).
- **R5.2:** 9:16 clip re-export: **23,537,591 B (23.5 MB), 20.52 s** at 8M vs the Phase 5 33.5 MiB / 30.48 s at 10M.
  16:9 clip: **7,114,895 B, 13.29 s** at 5M. Hardware VideoToolbox used on both.
- **R5.3:** new clip 2 export manifest record has `watermarkName: "Corner Text"` and profile id.
- **Fake captions E2E:** generated all platforms for clip 2 (exported) and clip 3 (not exported) with
  `fake/captions`; both `done`. Export manifest record got
  `captionsPath: output/phase-6-captions-test/02-getting-permission-2.captions.md`; the unexported clip got
  `project/captions/clip-3.captions.md`. Clip 2’s `.captions.md` contains YouTube/Instagram/TikTok/LinkedIn/X sections.
- **Humanizer rewrite:** `fake/captions-violations` produced 6 violations; logs showed
  `Rewriting 6 humanizer violation(s)…`, then a clean record.
- **Platform regenerate:** edited YouTube title, regenerated only X; the title stayed “Edited permission title”, X
  updated, history grew.
- **History:** restored an earlier version successfully.
- **Loader:** Clips JSON library still has 3 built-ins; `builtin-captions-v1` is ignored; captions prompt reads as-is.
- **Cleanup:** test project deleted, test outputs and caption markdown removed, fake key/watermark profiles cleared,
  settings reset. `~/ClipForge/projects` empty; free disk **4.2 GiB (74% used)**.

## Known issues / risks

- No live OpenRouter key: fake-server path only. Structured output and real provider pricing/latency remain unverified.
- Batch clip checkboxes/generate-selected and per-field copy are missing.
- Malformed-response E2E was not run; unit parsing rejection is covered.
- Rewrite cost/tokens not accumulated in the record.
- The caption UI model picker is a simple select, not the Phase 3 rich picker.
- Chrome Headless Shell (~459 MB) remains cached in `node_modules/.remotion`; user `uploaded_videos` was untouched.
- The 27 GB user media and 4.2 GiB free disk mean large caption batches should stay small until cleanup.

## Decisions made (not in the docs)

- Captions request is non-streamed for simpler structured JSON and per-clip cancellation; `temperature 0.8`.
- Structured output is enabled when the model advertises `supportsJsonMode`; `provider.require_parameters` is included.
- One rewrite only; safe fixes remove dashes/en dashes and trim hashtags, everything else stays as warnings.
- Captions for unexported clips are written into the project; exported clips write next to the MP4 and update the
  manifest additively.
- History entries store the previous current captions with timestamp and reason (`generate`, `edit`, `restore`).
- Short-side sizing replaces output-height sizing for captions and text watermarks.
- Export bitrate table follows the 8M/6M/5M instruction with a ×1.5 High option.
- Test project, renders, markdown, fake key, watermark profiles and caption settings were cleaned up.

## Questions for Claude

- None blocking. If batch generation is required, add checkboxes/generate-selected in a small follow-up.

## Dependency versions added

- No new dependencies; all `@remotion/*` remain **4.0.548** exact. `jsonrepair` remains 3.15.0.
