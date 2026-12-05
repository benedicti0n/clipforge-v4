CLIPFORGE_PROMPT_BEGIN phase=7 id=P7

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 6 was reviewed and **accepted with
gaps** (portrait captions now fit on 2 lines, exports are 30% smaller and faster). This is **Phase 7 — Prototype
hardening**: close the Phase 6 gaps, package the app for Apple Silicon, run a real long-video end-to-end test, and
hand the first prototype to Ashesh.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`.
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete, move or modify Ashesh's own files** (especially `uploaded_videos`). Only clean up what you created.
- **Disk ≈ 4.2 GiB free.** Preflight every large write; keep the long-video test ≤ 600 MB on disk; delete test
  artifacts at the end (keep the `.dmg` only if ≥ 2 GiB stays free, otherwise delete it and say so).
- All `@remotion/*` at **4.0.548 exact**. Smaller commits than Phase 6 (that phase was one large feature commit).

## Part A — Phase 6 gaps (one commit each)
- **R6.1 Batch captions (F5.1).** Checkbox list (exported clips checked by default), select all / none, and
  **Generate selected** that queues one job per clip, max 2 in parallel, with per-clip status and cancel all.
- **R6.2 Per-field Copy (F5.5).** A copy button on every field (title, description, caption, hashtags, post) in
  addition to Copy all.
- **R6.3 Rich model picker.** Reuse the Phase 3 model combobox component (search, favorites, prices, context, JSON-mode
  tag) for the captions model instead of the simple select.
- **R6.4 Cost accounting.** Add the rewrite request's usage/cost to the captions record (sum, plus a per-request list).
- **R6.5 Malformed-response E2E.** Exercise the malformed captions fixture end to end (card shows a clear error and a
  Retry button; nothing saved).

## Part B — Robustness
- **Startup recovery:** on launch, any step stuck in `running` (app quit or crashed mid-job) goes back to `ready`
  (or `done` if its outputs are valid) and leftover temp files (`.part`, `.copy-*`, `.encode-*`, `.render-*`, partial
  WAV/transcripts) inside ClipForge's own project/output folders are removed. Unit test the recovery rules.
- **Logging:** main-process log file `userData/logs/clipforge-YYYY-MM-DD.log` (rotate, keep 7 days) capturing job
  starts/ends/errors and unhandled errors/rejections; renderer error boundary per step with "Copy error" and "Reload
  step". "Open logs folder" in Doctor.
- **v3 layout polish (deferred in Phase 2):** Transcription Start/Cancel buttons at the bottom of the models column, like
  the v3 screenshot.
- **Dependencies:** review the 4 high `npm audit` advisories; upgrade transitive packages only where it doesn't change
  any `@remotion/*` version or break tests; document the rest in the report.

## Part C — Packaging for Apple Silicon (unsigned prototype)
- Add **electron-builder** (exact version): target `dmg` + `zip`, **arch arm64 only**, `productName: ClipForge`,
  `appId: dev.clipforge.app`, ad-hoc signing (`identity: null` / `-`), hardened runtime off for now, no notarization.
- `extraResources`: `resources/prompts`, the render worker, `scripts/whisper-*.mjs`, and a **build-time Remotion
  bundle** (`scripts/bundle-remotion.mjs` run in `prebuild:app`; the app uses the shipped bundle when packaged and
  keeps the hash cache in dev).
- Chrome Headless Shell: in packaged builds call `ensureBrowser({ ... })` so it installs under
  `userData/remotion-browser/` (not inside the app bundle), and pass `browserExecutable` to the renderer.
- Resolve every runtime path through one helper (`src/main/resources.ts`) that switches on `app.isPackaged`.
- Packaged apps launched from Finder have a short PATH: confirm ffmpeg/ffprobe/yt-dlp lookups still find Homebrew.
- Script `npm run dist:mac`. Build the `.dmg`, mount it, run the app **from the mounted image or a copy in
  `~/Applications`** (not `/Applications`), and do a packaged smoke test: Doctor all green (except disk warning if any),
  open a project, transcribe a short clip with Tiny, open Clip Studio, export one 16:9 clip, generate captions with the
  fake server. Report app size, dmg size, cold launch time, and any Gatekeeper steps needed (`xattr -dr
  com.apple.quarantine`), and write them in README.

## Part D — Long-video end-to-end on the M1
- Use one **public, Creative Commons or freely licensed talk/podcast of 30–60 minutes** from YouTube at ≤ 720p (pick
  via `yt-dlp "ytsearch5:creative commons podcast episode"` and choose one with a CC license in its metadata; record
  URL + license in the report). Download through the app.
- Transcribe with **Base** (Metal). If `OPENROUTER_API_KEY` exists, run **one** real Clips JSON request (cheapest model
  with context ≥ 128k and prompt price ≤ $0.50/M, **medium** bucket, max 5 clips) and one captions batch for 2 clips;
  otherwise extend the fake server so it returns 5 medium clips with valid timestamps taken from the real transcript.
- Clip Studio: smart-cut all 5, export **2** of them (one 9:16 Bold Pop + image watermark, one 16:9 Clean Subtitle), and
  generate captions for both.
- **Report an M1 timing table for the whole pipeline**: download, probe, audio extract, whisper (wall + realtime factor
  + peak RSS), LLM (live or fake), cuts (per clip), bundle (warm), renders (per clip, fps, encoder, size), captions.
  Also report UI responsiveness with the long transcript (scroll, search) and the renderer's memory.
- Commit 2 frames from each export (≤ 120 KB) to `docs/reports/phase-7/`.
- Delete the test project and outputs at the end.

## Part E — Docs and handoff
- **README.md** final: what ClipForge does (the 5 steps), requirements, install from dmg (Gatekeeper note) and from
  source, first-run checklist (Doctor, install whisper engine, download a model, add an OpenRouter key), where files
  live, troubleshooting (disk space, yt-dlp updates, Metal, VideoToolbox, fonts need internet), and known limitations.
- Update `docs/ARCHITECTURE.md` for what changed during the build (smart cut, `.mjs` render worker, short-side caption
  sizing, bitrate table, build-time bundle, browser location). Mark every F-item in `docs/FEATURES.md` truthfully;
  move unbuilt ideas to "Later".
- Add `docs/PROTOTYPE_NOTES.md`: a one-page guide for Ashesh's review: how to try each step in 10 minutes, what to look
  at, and a list of decisions Claude/OpenCode took on his behalf during the unattended run (smart cut, exact
  `transcriptionPart` replacement, concurrency 6, bitrate table, preset list, captions rules), each with how to change it.
- Tag `v0.1.0-prototype` in addition to `phase-7-done`.

## Acceptance checklist (Claude verifies)
- [ ] R6.1–R6.5 done with tests.
- [ ] Startup recovery, logs, error boundaries, v3 Start/Cancel placement.
- [ ] arm64 dmg builds; packaged smoke test passes (or blockers clearly reported); paths and browser location correct.
- [ ] Long-video E2E done with the full M1 timing table and frames.
- [ ] README, ARCHITECTURE, FEATURES, PROTOTYPE_NOTES updated; tags pushed.
- [ ] typecheck, lint, tests pass.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_7.md`; add `P7` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits; push to `main`; tag `phase-7-done` and `v0.1.0-prototype`; push the tags.
3. Write `docs/reports/PHASE_7_REPORT.md` (HANDOFF template, all commit hashes, timing table, packaging results).
   Commit, push. Update `handoff-state.json` (`lastReportPhase: 7`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=7`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P7-FIX1` (a fix-up) or `CLIPFORGE_STATUS DONE` (prototype accepted; stop
   the loop and print `ClipForge v0.1.0 prototype is ready for Ashesh's review.`). If a fix-up is found and not in
   `executed`, copy the text between the markers exactly, paste it into this OpenCode terminal and run it. If nothing
   new or `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop
   and print `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P7
