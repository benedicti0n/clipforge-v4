CLIPFORGE_REPORT phase=2

## Summary

Phase 2 adds the complete local **Transcription** step: whisper.cpp 1.9.6 is built from the app with streamed Metal
build logs, Tiny and Base models download/cache/select/delete through six v3-style model cards, audio is extracted
to 16 kHz WAV, transcription runs with word-level timestamps and live progress/logs, and the transcript is shown in
a virtualized searchable panel with TXT/SRT export, SRT upload with approximate timing and remove/reset. R1.1
(YouTube size estimate), R1.2 (heavy-job queue) and the two Phase 1 question items (yt-dlp installer test and
video-path validation test) are done. Final checks: **166 tests passing**, typecheck/lint/build green; Tiny and Base
stay cached, the test project was deleted to Trash, and free disk is **1.2 GB**.

## Implemented (by feature ID)

- **R1.1 — YouTube estimate fixed.** Metadata now runs with the same `-f` selector as the download and uses
  `requested_formats[].filesize ?? filesize_approx`; falls back to duration × tbr, then top-level approx, and only
  then the max-format fallback. Three unit-test branches.
- **R1.2 — Heavy-job lock.** `JobManager.start(type, runner, { heavy: true })` allows one heavy job at a time;
  later heavy jobs stay `queued`, log `Waiting for <type> to finish`, and start FIFO after the active job actually
  settles. Cancel-while-queued and queue-order tests. Source upload/YouTube, yt-dlp install/update and all Whisper
  jobs are heavy.
- **Phase 1 question items.** yt-dlp install is injectable (`fetch`, write/chmod/rename/remove, verify, space
  check) with success, verification-failure and HTTP-failure tests. Shared `validateVideoFilePath()` is used by
  main-side inspection and unit tested for drag/drop paths.
- **F2.1/F2.2 — Engine + model cards.** Six cards (Tiny 75 MB, Base 142 MB, Small 466 MB recommended, Medium 1.5 GB,
  Large-V2/V3 2.9 GB) with speed/accuracy copy, not-cached/downloading/cached/selected states, per-card progress and
  cancel, red delete action, folder button, cached pills and persistent selection. Tiny/Base were downloaded (and
  Tiny deleted/re-downloaded through the UI). Small correctly failed preflight with
  `Need 1.5 GB free, only 1.2 GB available on this Mac`; larger models were not downloaded.
- **F2.2 engine install.** `installWhisperCpp` is run through an Electron-as-Node wrapper so every clone/CMake/make
  line streams into Job logs. Install took **48.9 s**, produced `build/bin/whisper-cli`, and Doctor now reports the
  whisper.cpp folder green. Heavy job + ~500 MB disk check. Metal build confirmed in the transcription log.
- **F2.3 — Language + model selection.** Fourteen languages (Auto default), persisted per project; selected model
  persisted in settings and auto-reconciled with cached models.
- **F2.4 — Transcription job.** ffmpeg extracts mono 16 kHz PCM WAV with `-progress pipe:1`; disk is preflighted
  (32 KB/s × duration); `transcribe()` runs with token-level timestamps, `splitOnWord`, flash attention, 4 threads,
  language and AbortSignal; a single no-DTW retry is built into the wrapper; `toCaptions()` becomes `words.json`.
  Audio is deleted after success unless `keepAudio` is enabled (now exposed in Settings). Cancel kills the process
  group and removes temp audio/result files.
- **F2.5 — Output panel.** Timestamped lines, `@tanstack/react-virtual` list, search with match highlighting and
  next/prev, click-to-copy, words/line counts, approximate badge, Metal badge, Txt/Srt/Upload/Remove/→ Clips JSON
  toolbar. Virtualization measured with a 5,000-line SRT (21 DOM rows rendered).
- **F2.6 — Words.** `words.json` is the Remotion Caption shape `{ text, startMs, endMs, confidence }[]`; 289–290
  real words for the test clip.
- **F2.7 — TXT/SRT.** Writers are unit tested; both files are produced in `transcript/`. Save dialogs call
  `dialog.showSaveDialog` with `~/Downloads/<project>-transcript.<ext>` defaults.
- **F2.8 — SRT upload.** File input → `parseSrt` → overlap normalization/warnings → weighted word approximation.
  Verified with a 5,000-line SRT: 50,000 approximate words, `Approximate timing` badge, Clips JSON unlocked.
- **F2.9 — Remove transcript.** Confirm dialog deletes transcript/audio files, clears `project.transcription`,
  returns the step to ready and re-locks Clips/Studio/Captions. Verified through the UI, then re-transcribed.
- **F2.10 — Continue.** “→ Clips JSON” switches to the Clips JSON placeholder with Clips ready.

## Not done / partially done

- **Native TXT/SRT save dialogs were not driven by automation.** The content builders and filenames are covered by
  `tests/whisper-output.test.ts`, and real SRT/TXT files were produced; the final save dialog itself is standard.
- **The Install Whisper button was not clicked through its dialog** because the engine was already installed. The
  install was invoked through the same `transcription.install` IPC the button uses, with full streamed logs.
- **Start/Cancel is in the transcription controls card, not literally at the bottom-left** of the models column.
  Functionality and status are present; this is a layout-only deviation from the v3 reference.
- No second ~5 minute speech clip was transcribed because the disk is nearly full; one 1:57 public clip covered
  Tiny/Base/CPU/Metal.
- Core ML / ANE encoders are out of scope as instructed.
- Small/Medium/Large were not downloaded (by instructions); only Small's DISK_FULL path was exercised.
- Peak RSS was measured for Base-Metal only (`ps` polling); Tiny/CPU RSS not captured.

## Commits

| Hash (short) | Message |
|---|---|
| `fdd2497` | chore: save Phase 2 prompt and mark P2 executed |
| `673688f` | fix(source): estimate YouTube bytes from requested formats and tbr (R1.1) |
| `7efc2ef` | feat(jobs): serialize heavy jobs with a FIFO queue (R1.2) |
| `1e08dfe` | test(source): cover yt-dlp installer hooks and video path validation |
| `4814794` | chore(deps): pin Remotion whisper helpers 4.0.548 and react-virtual |
| `2261a38` | feat(transcription): shared word/segment schemas and transcript utilities (F2.4) |
| `d7c14ca` | feat(transcription): whisper engine, models, audio and transcription backend (F2.1–F2.6) |
| `609c038` | feat(transcription): v3-style models, virtualized output, search and SRT tools (F2.1–F2.10) |
| `1a146cc` | fix(transcription): start with the selected model and guard concurrent SRT upload (F2.3, F2.8) |
| `c27843a` | docs(transcription): mark F2.1–F2.10 and Phase 2 tasks complete |
| `321a3df` | fix(config): remove @remotion alias that shadowed the npm package scope |
| `8b4d9f1` | fix(transcription): live log tail, keep-audio setting and export content test (F2.4, F2.7) |

Tag: `phase-2-done` → `8b4d9f1e58da8a3cf7043f094cce89b9b9c7c21d8659a548303e9a03bf5d0ccf`

The report/state commit follows.

## Files changed (key ones)

- `src/shared/schemas/transcription.ts` — models/sizes/descriptions, 14 languages, engine/model state, words,
  segments, output; `WHISPER_CPP_VERSION = 1.9.6`.
- `src/shared/transcript.ts` — word→line grouping (punctuation/700 ms/7 s/20 words), SRT normalization,
  weighted SRT→word approximation, TXT/SRT builders; 5,000-word performance test.
- `src/shared/whisper-state.ts` — cached-model selection and card-state reducer.
- `src/main/services/whisper/index.ts` — engine install wrapper, model download/delete, ffmpeg audio, transcribe
  wrapper, Metal parsing, words/SRT/TXT, upload/export/remove.
- `scripts/whisper-install.mjs`, `scripts/whisper-transcribe.mjs` — Electron-as-Node wrappers that keep
  `installWhisperCpp`/`transcribe` output streamable; transcribe wrapper retries once without DTW.
- `src/main/jobs/job-manager.ts` — heavy FIFO lock and `hasPendingJob`.
- `src/renderer/src/steps/transcription/TranscriptionStep.tsx` — the full step UI.
- `src/renderer/src/stores/app-store.ts`, `src/main/ipc/index.ts`, `src/shared/ipc-contract.ts`,
  `src/preload/index.ts` — typed transcription APIs, job refresh, model/language/output state.
- Tests: `tests/transcript.test.ts`, `tests/whisper-state.test.ts`, `tests/whisper-output.test.ts`,
  `tests/ytdlp-install.test.ts`, `tests/source-path.test.ts`, extended `ytdlp.test.ts`, `job-manager.test.ts`,
  `settings.test.ts`.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **166 passed / 0 failed across 21 files
  in 784 ms** · `npm run build` pass.
- **Build:** main 137.55 kB in 167 ms; preload 5.43 kB in 10 ms; renderer 2,438 modules, CSS 77.94 kB, JS 1,633.95 kB
  in 1.83 s. Production `npm run start` loads the `file://` renderer and the transcription output/model state.
- **Whisper install:** `installWhisperCpp` → whisper.cpp **1.9.6**, build **48,883 ms**, install folder **363 MB**;
  build logs streamed into the job (CMake/make lines visible). Metal build confirmed at runtime.
- **Models:** Tiny 74.1 MB in 9.1 s (8.2 MB/s); Base 141.1 MB in 16.5 s (8.5 MB/s). Both remain cached. Small
  preflight: **DISK_FULL** `Need 1.5 GB free, only 1.2 GB available on this Mac` (no partial file). Tiny was deleted
  and re-downloaded through the model card UI; Base was selected by clicking its card.
- **M1 transcription table (1:57 / 117.1 s public test video):**

| Run | Audio extract | Whisper wall | Total job | Realtime factor | Notes |
|---|---:|---:|---:|---:|---|
| Tiny, Metal | ~206 ms | **3.361 s** (warm) | 3.779 s | **34.84×** | first cold run 15.35 s incl. first Metal library compile |
| Base, Metal | 206 ms | **4.587 s** | 4.801 s | **25.53×** | final stored run |
| Base, CPU (`-ng`) | ~229 ms | **8.625 s** | 8.895 s | **13.58×** | Metal ≈1.88× faster |

- **Metal log line:** `ggml_metal_library_init: using embedded metal library` (also
  `ggml_metal_device_init: tensor API disabled for pre-M5 and pre-A19 devices`). Stored in
  `project.transcription.metalLine`; `Metal ✓` badge shown next to the selected model and output header.
- **Peak RSS:** Base-Metal `whisper-cli` max RSS **375,840 KB (~367 MB)** measured by polling `ps` during the run.
- **Word timestamps:** 289–290 words. First ten: `This 210–280 (0.96)`, `video 280–630 (0.99)`, `will 630–910 (0.99)`,
  `introduce 910–1540 (0.99)`, `you 1540–1760 (0.99)`, `to 1760–1910 (0.98)`, `creative 1910–2530 (0.57)`,
  `commons 2530–2980 (0.38)`, `licenses 2980–3720 (0.85)`, `which 3720–3840 (0.45)`. Spot-checked the first three
  against line 1 `[00:00–00:06]`; all fall inside the spoken line.
- **Output UI:** 24 lines for the real transcript; search “creative” → **7 matches**, highlighted marks, copy line
  produced `[00:00–00:06] This video…` on the clipboard. 5,000-line SRT upload → 5,000 segments; the virtualized
  list rendered **21 DOM rows**, scrolled to 159,716/160,000 px, and line 5,000 was reachable.
- **SRT upload:** 5,000-line fixture → 50,000 approximate words, origin `uploaded-srt`, approximate badge; then
  removed and re-transcribed to a real Base transcript.
- **Cancel:** cancelled mid-whisper at ~48%, status `cancelled`, no temp audio/result files, previous transcript
  preserved and step still done. (A fresh cancel with no previous transcript returns the step to ready.)
- **Remove/reset:** UI confirm deleted transcript/audio files, cleared `project.transcription`, set Transcription =
  ready and re-locked Clips/Studio/Captions; re-running Base restored done and unlocked Clips.
- **Persistence:** quit/relaunch restored the project, Base transcript, output segments, cached models, selected
  model and language. Hindi selection persisted across a reload, then reset to Auto.
- **Doctor:** 5/6 ready — ffmpeg 8.1.1, ffprobe 8.1.1, yt-dlp 2026.11.23, Xcode CLT, whisper.cpp folder green;
  disk warning **1.2 GB free**. Test project was 4.8 MB and was deleted to Trash; Tiny/Base models were kept.
- **Tests added:** R1.1 branch tests, heavy queue/cancel tests, installer hooks, video-path validation, transcript
  grouping (incl. 5,000 words), SRT approximation/normalization, TXT/SRT writers, output/export builder, model state.

## Known issues / risks

- **Free disk is 1.2 GB (99% used).** The whisper build is 363 MB and Tiny/Base are 215 MB. Small/Medium/Large
  cannot be cached safely; Doctor warns. No user files were touched.
- Native save dialogs for Txt/Srt and the install confirmation dialog were not automated (macOS TCC blocks UI
  scripting); underlying content/build paths are tested.
- Start/Cancel placement is functional but not the literal v3 bottom-left.
- The `@remotion` path alias was removed: it shadowed the npm `@remotion/*` scope and broke Vitest resolution.
- whisper.cpp install output is streamed through a wrapper script; packaging must include `scripts/*.mjs` as
  extraResources in a later phase.
- Core ML/ANE encoders are intentionally out of scope.
- First Tiny run had a 15.35 s cold Metal compile; warm runs are representative.
- Test project is in Trash; models remain cached for later phases.

## Decisions made (not in the docs)

- Pinned `@remotion/install-whisper-cpp` **4.0.548** (latest Remotion 4.x at the time) and whisper.cpp **1.9.6**;
  all future Remotion packages must use 4.0.548.
- Used Electron-as-Node wrapper scripts so the package's inherited build/whisper stdout is captured by the job log
  system; direct `printOutput: true` would only reach the app's terminal.
- Added a no-DTW retry path in the transcribe wrapper; it spreads segment text into weighted words if token-level
  timestamps fail, marks the result approximate and logs the retry.
- Whisper jobs (install, model download, transcribe) and source/yt-dlp jobs are `heavy`, serialized FIFO.
- Small is recommended on M1; only Tiny/Base were downloaded because of disk. Selection persists in settings and
  auto-reconciles to the smallest cached model when the preferred one is unavailable.
- Keep-audio is now exposed in Settings (default off); transcription deletes the WAV after success.
- Model metadata (sizes/descriptions) is shared data, so the UI and preflight always agree.
- SRT upload fixes overlaps by clamping and warns; it never fails a usable file for duration overrun (±2 s warning).

## Questions for Claude

- Do you want a follow-up commit for the literal bottom-left Start button placement before Phase 3?
- Should TXT/SRT save-dialog behavior get an injected-dialog integration test like the folder picker?
- Any preference for keeping the whisper.cpp `.git`/build cache (current 363 MB) versus pruning build objects to
  recover ~100–200 MB before Phase 3?

## Dependency versions added

| Package | Version |
|---|---|
| @remotion/install-whisper-cpp | 4.0.548 (exact) |
| @remotion/captions | 4.0.548 (transitive, exact) |
| @tanstack/react-virtual | 3.14.32 |
| whisper.cpp | v1.9.6 (built locally) |
| Existing Electron/React/Vite/Tailwind/TS/zod/zustand/vitest stack | unchanged |
