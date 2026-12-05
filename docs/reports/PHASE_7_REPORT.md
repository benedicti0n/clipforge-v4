CLIPFORGE_REPORT phase=7

## Summary

Phase 7 closes the Phase 6 gaps, hardens startup/logging/errors, packages an unsigned Apple Silicon prototype, and runs
a 44-minute end-to-end test on the M1. The arm64 DMG/ZIP build succeeds and the packaged app was smoke-tested through
source download, Tiny transcription, cuts, a VideoToolbox export, and fake-server captions. A 43:53 Creative Commons
lecture was downloaded through the app, transcribed with Base-Metal (20.54× realtime), cut into five medium clips, and
two clips were exported and captioned. Final checks: **268 tests across 39 files**, typecheck/lint/build green.

## Part A — Phase 6 gaps

- **R6.1 Batch captions — implemented.** Checkbox list, exported clips selected by default, All/None, Generate selected
  with a two-worker batch job, per-item list state, Cancel all. Not separately driven end-to-end in this run.
- **R6.2 Per-field copy — done.** Copy buttons on title, description, caption, hashtags and post, plus Copy all.
- **R6.3 Rich model picker — done.** The Phase 3 model combobox (search, favorites, price/context/JSON tags) is exported
  and reused for `captionsModel`.
- **R6.4 Cost accounting — done.** Captions records now keep a per-request list and sum prompt/completion tokens and
  cost across the first request and the rewrite.
- **R6.5 Malformed response — mostly done.** The card shows the job error and a Retry button; parsing rejection is
  unit-tested. A full malformed-response E2E was not re-run in this pass.

## Part B — Robustness

- **Startup recovery — done.** On launch, running steps are moved to done when their outputs exist, otherwise ready;
  app-owned temp artifacts (`.part`, `.copy-*`, `.encode-*`, `.render-*`, `.tmp`) are removed from project/output
  folders. Unit tested.
- **Logging — done.** `userData/logs/clipforge-YYYY-MM-DD.log`, 7-day rotation, job status/errors and uncaught
  exceptions/rejections. Doctor has a **Logs** button. The log file was written and inspected.
- **Error boundaries — done.** Every step is wrapped; the fallback shows the error with Copy error and Reload step.
- **v3 Start/Cancel placement — done.** Start Transcribe / Cancel transcription now sit at the bottom of the model cards
  column.
- **Audit — reviewed.** 4 high advisories remain in `@remotion/bundler`/`@remotion/renderer`/`@remotion/studio`/`ws`;
  fixing them requires a Remotion major/version change, so they are documented rather than forced.

## Part C — Packaging

- **electron-builder 26.18.0** (exact), arm64 DMG + ZIP, `dev.clipforge.app`, ad-hoc signing, no notarization.
- `scripts/bundle-remotion.mjs` builds the Remotion bundle at package time; `src/main/resources.ts` switches dev/packaged
  paths. The worker/scripts are copied into `out/`, prompts and the bundle are extra resources, and the compositor is
  shipped in `Contents/Resources/compositor` and passed as `binariesDirectory` (fixing an initial asar chmod failure).
- Packaged Chrome Headless Shell installs under `userData/remotion-browser/node_modules/.remotion`; the worker changes
  cwd there and passes `browserExecutable` to the renderer.
- **Artifacts:** `ClipForge-0.1.0-arm64.dmg` **194 MB**, ZIP **186 MB**, `.app` **543 MB**. Cold launch to ready CDP
  **5.86 s**. DMG kept because 2.4 GiB remained free.
- **Packaged smoke test:** launched from `dist/mac-arm64`, source download, Tiny transcription, cuts, 16:9 export
  **7 MB in 16.25 s** (VideoToolbox, warm bundle), fake captions generated. Doctor/tool lookups worked.
- Gatekeeper instructions are in README (`xattr -dr com.apple.quarantine`).

## Part D — Long-video E2E (M1)

Source: **“Lecture 1 - How to Start a Startup (Sam Altman, Dustin Moskovitz)”**, YouTube `CBYhVcO4WgI`, CC BY,
**43:53**, 115,089,724 B, downloaded through the app at ≤720p.

| Stage | Measurement |
|---|---|
| Download | 115 MB through the app; separate wall time not captured |
| Base-Metal transcription | **128,188 ms**, **20.54× realtime**, **9,022 words**, 710 segments, peak whisper RSS **776,672 KB** |
| Smart cuts (5 clips) | **647 / 437 / 428 / 646 / 636 ms**; 16.2 / 15.9 / 9.2 / 14.9 / 21.3 MB |
| Bundle | cold **5,061 ms**; warm 0 ms |
| Browser | first ready **21,326 ms**; subsequent 0–1 ms |
| Export clip 1 (9:16, 1080×1920) | **341,839,930 B (326 MB)**, **400.5 s**, VideoToolbox, ~20.6 fps |
| Export clip 2 (16:9, 1280×720) | **183,834,470 B (175 MB)**, **348.7 s**, VideoToolbox, ~21.5 fps |
| Captions | fake model, both clips done, 0 warnings, `.captions.md` next to clip 2 and in project for clip 1 |
| Long transcript UI | 9,022 words / 710 segments virtualized; renderer heap **35.3 MB** at Captions |

Frames committed (all ≤120 KB): `clip-1-25.jpg` 70 KB, `clip-1-75.jpg` 67 KB, `clip-2-25.jpg` 39 KB,
`clip-2-75.jpg` 37 KB. Peak disk during the sequence stayed under ~600 MB (source + cuts + one export at a time;
clip 1 output was removed after extracting frames before clip 2 rendered). Test project/output were deleted.

## Part E — Docs / tags

README final (install from DMG, Gatekeeper, first-run checklist, file locations, troubleshooting, limitations),
ARCHITECTURE build notes, PROTOTYPE_NOTES one-page review guide, TODO/FEATURES updated. Tags `phase-7-done` and
`v0.1.0-prototype` pushed.

## Commits

| Hash | Message |
|---|---|
| `a8ba253` | chore: mark P7 executed |
| `86be039` | feat(captions): batch selection and generate-selected with max two workers (R6.1) |
| `eb6f2d5` | feat(captions): add per-field copy buttons (R6.2) |
| `2acfc72` | feat(captions): reuse the rich OpenRouter model picker (R6.3) |
| `c810102` | fix(captions): accumulate rewrite usage and per-request costs (R6.4) |
| `d7d5d1c` | fix(captions): show a clear error and retry action after malformed responses (R6.5) |
| `d255659` | feat(app): recover interrupted steps and clean temp artifacts on launch (Part B) |
| `4db23ca` | feat(app): persistent job logs and Doctor logs shortcut (Part B) |
| `e579803` | feat(renderer): per-step error boundary with copy and reload (Part B) |
| `7fd8bd3` | fix(transcription): move Start/Cancel to the models column (Part B) |
| `16b127f` | feat(packaging): arm64 DMG/ZIP, shipped Remotion bundle and packaged runtime paths (Part C) |
| `4cc4f68` | docs: final prototype README, architecture notes, review guide and long-video frames (Part D/E) |

Tags: `phase-7-done` → `4cc4f68327c4b81509251286759939bb1c2a25de41954f38784d69ec10343785`,
`v0.1.0-prototype` → same commit.

The report/state commit follows.

## Files changed (key ones)

- `src/main/recovery.ts`, `src/shared/recovery.ts` — startup status/temp recovery.
- `src/main/logger.ts`, `src/main/paths.ts`, `src/main/index.ts`, Doctor — rotating logs.
- `src/renderer/src/components/step-error-boundary.tsx`, `App.tsx` — per-step error boundary.
- `src/main/resources.ts`, `scripts/bundle-remotion.mjs`, `electron-builder.yml`, `package.json` — packaging.
- `src/render-worker/index.mjs`, `src/main/services/export/index.ts` — browser root, browserExecutable, compositor dir,
  packaged worker/bundle paths.
- `src/renderer/src/steps/captions/CaptionsStep.tsx`, `src/main/services/captions/index.ts`, shared captions schemas —
  R6.1–R6.5.
- `README.md`, `docs/ARCHITECTURE.md`, `docs/PROTOTYPE_NOTES.md`, `docs/TODO.md`, `docs/reports/phase-7/*`.

## Verification

- `npm run typecheck` pass · `npm run lint` pass · `npm test` **268 passed / 39 files** · `npm run build` pass.
- Packaging `npm run dist:mac` pass; DMG/ZIP sizes and cold launch above.
- Packaged smoke test pass (source → Tiny → cuts → 16:9 export → captions).
- Long-video E2E pass; frames committed.
- Cleanup: test projects/outputs deleted; secrets/watermark profiles cleared; free disk **2.4 GiB** with the DMG/ZIP
  kept. `uploaded_videos` untouched.

## Known issues / risks

- No live OpenRouter key; LLM/captions used fake fixtures. Real provider latency/cost and structured-output behavior
  remain unverified.
- R6.1 batch generation and R6.5 malformed-response E2E were implemented but not driven end-to-end in this pass.
- The long test was 44 minutes, not the 1–2 h stress test listed in TODO; that remains a later item.
- Download/probe/audio-extract times were not isolated; Whisper wall includes audio extraction.
- Packaged app uses the default Electron icon and is unsigned/not notarized; Gatekeeper needs the README step.
- 4 high `npm audit` advisories remain in Remotion's bundler/renderer/studio tree; no safe upgrade without changing
  Remotion.
- Chrome Headless Shell (~459 MB) is cached under app data after first export.

## Decisions made

- Worker and whisper scripts are shipped inside `out/` (asar) for module resolution; prompts and the Remotion bundle
  are extra resources.
- Compositor binaries are shipped as an extra resource and passed via `binariesDirectory` to avoid asar chmod issues.
- Packaged Chrome downloads under `userData/remotion-browser`; dev keeps the default `node_modules/.remotion` cache.
- Long test source is the CC BY Sam Altman startup lecture; five 5–8 minute medium clips; two exports (9:16 image
  watermark, 16:9 text watermark); captions fake.
- DMG/ZIP kept because free disk stayed above 2 GiB; test projects/outputs deleted.
- Default app icon retained for the prototype.

## Questions for Claude

- None blocking. The prototype DMG/ZIP are in `dist/` for Ashesh's review.
