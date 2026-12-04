CLIPFORGE_PROMPT_BEGIN phase=2 id=P2

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 1 was reviewed and **accepted**
(clean process-group cancel, good disk preflight, honest gaps). This is **Phase 2 — Transcription (F2.1–F2.10)**,
plus small Phase 1 follow-ups.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md` (arm64, Metal, VideoToolbox, low memory, report timings).
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete or move Ashesh's own files to free disk space.** Only clean up files you created for testing.
- **Disk is ~2.7 GB free.** In this phase download and test **only the Tiny and Base models**. Do not download
  Small, Medium or Large on this Mac; their buttons must still work and must hit the disk preflight correctly.

## Answers to your Phase 1 questions
1. Reference-file MediaServer grant: **accepted**, keep it.
2. yt-dlp installer: **yes**, add an injected-fetch/injected-fs unit test (download → chmod → `--version` check, and the
   failure path).
3. Drag/drop: no full UI harness. Add a unit test for the pure drop-path extraction/validation function only.

## Phase 1 review follow-ups (one commit each, first)
- **R1.1 YouTube size estimate too high.** When top-level `filesize_approx` is missing, the code takes the **max of all
  formats**, which can be a 4K stream and wrongly trip DISK_FULL on this low-disk Mac. Run the metadata call with the
  same `-f` selector as the download and sum `requested_formats[].filesize ?? filesize_approx`; fall back to
  `duration × tbr` estimate; only then the max. Unit test all three branches.
- **R1.2 Heavy-job lock.** Add a `heavy` flag to JobManager jobs (download, copy, audio extract, whisper, model download,
  whisper install; later cut and render). Only one heavy job runs at a time; others queue with status `queued` and show
  "Waiting for … to finish". Unit test queue order and cancel-while-queued.
- Tick both under "Review findings" in `docs/TODO.md`.

## Phase 2 scope — Transcription
Read `docs/FEATURES.md` F2.x and `docs/ARCHITECTURE.md` §8 and §12.

### Whisper engine (F2.2 install part)
- Add `@remotion/install-whisper-cpp` pinned to an **exact** version (no `^`). Pick the latest stable Remotion 4.x and
  write the version in the report: **every `remotion` / `@remotion/*` package added in later phases must use this same
  version.**
- `installWhisperCpp({ to: userData/whisper.cpp, version })` with the latest whisper.cpp version that package supports
  (≥ 1.7.4, so `build/bin/whisper-cli` is used). Run it as a heavy Job with streamed build logs and `ensureFreeSpace`
  (~500 MB). Show "Install Whisper engine" in the step when not installed; Doctor turns green after.
- **Verify Metal is used**: the whisper log must contain the Metal backend init (e.g. `ggml_metal_init` /
  `using Metal`). Parse it and show a "Metal ✓" badge next to the selected model. Report the exact log line.
- Core ML / ANE encoders need a Python conversion toolchain: **out of scope**, note it as a later idea.

### F2.1–F2.3 Model cards (match the v3 screenshot layout)
- Left column "Whisper Models" with folder icon (opens models folder) and "Selected: X" indicator. 2×3 grid of cards:
  Tiny 75 MB "Fastest, least accurate", Base 142 MB "Fast & light", Small 466 MB "Balanced speed/accuracy",
  Medium 1.5 GB "High accuracy, slower", Large-V2 2.9 GB "Large v2 (better accuracy)", Large-V3 2.9 GB
  "Large v3 (best accuracy)".
- States: not downloaded (Download button), downloading (progress % + cancel), cached ("Cached" pill + red trash
  button), selected (accent ring + check). Only cached models are selectable. Selected model persists in settings.
- Download via `downloadWhisperModel({ model, folder: userData/whisper.cpp/models, onProgress })` as a heavy Job with
  `ensureFreeSpace(model size)`; partial files removed on cancel/failure. Delete removes the `.bin`.
- Language select: Auto (default), English, Hindi, Bengali, Spanish, Portuguese, French, German, Japanese, Korean,
  Chinese, Arabic, Russian, Italian. Persist per project.
- Recommend-badge: on M1 show "Recommended" on **Small** (best speed/accuracy balance on M1) but default-select the best
  cached model.

### F2.4 Transcription job
1. Audio: `ffmpeg -i source -vn -ac 1 -ar 16000 -c:a pcm_s16le -y project/audio/audio-16k.wav` (no video decode).
   `ensureFreeSpace(duration_s × 32 KB + margin)`. Progress from ffmpeg `-progress pipe:1` out_time vs duration.
2. `transcribe({ inputPath, whisperPath, whisperCppVersion, model, modelFolder, tokenLevelTimestamps: true,
   splitOnWord: true, language, onProgress, signal, flashAttention: true, additionalArgs: [['-t', '4']] ... })`.
   If token-level timestamps fail for a model, retry once without DTW and log it.
3. `toCaptions()` → `transcript/words.json` (`{ text, startMs, endMs, confidence }[]`, Remotion Caption shape).
4. Build segment lines for display/SRT: group words into lines that end at sentence punctuation or a pause > 700 ms or
   7 s length or 20 words. Pure function, unit tested. Write `transcript/transcript.srt` and `transcript/transcript.txt`.
5. **Delete `audio-16k.wav` after success** to save disk (setting `keepAudio`, default false).
6. Update `project.transcription` (model, language, paths, origin `whisper`, durationMs, word count, elapsed ms,
   realtime factor). Mark step `transcription` = done → unlocks Clips JSON.
- Start Transcribe (accent button) / Cancel Transcription (kills whisper process, removes partial outputs) at the
  bottom-left like v3. Live logs + progress shown in the right panel while running (and in the logs drawer).

### F2.5–F2.10 Output panel
- Right panel "Transcription Output": lines like `[00:00–00:06] text` (v3 style, `mm:ss` or `h:mm:ss`), virtualized with
  `@tanstack/react-virtual` (must stay smooth for a 3-hour podcast: test with a generated 5,000-line fixture), search
  box with match highlighting and next/prev, click a line to copy it.
- Toolbar (v3 order): **Txt** download, **Srt** download (save dialog, default `~/Downloads/PROJECT-transcript.(txt|srt)`),
  **Upload** (own .srt), **Remove** (red; deletes this project's transcript files, step back to ready, later steps
  re-locked), **→ Clips JSON** (accent).
- TXT format = the same timestamped lines as the UI.
- Uploaded SRT: parse with `srt.ts`, validate (monotonic, non-overlapping after fix-up, within source duration ±2 s
  — warn, don't fail), approximate `words.json` by spreading each line's words across its time weighted by word length;
  set origin `uploaded-srt` and show a "Caption timing approximate" badge.
- If no source yet, the step is locked (already handled by stepper).

## Testing on this Mac (low disk!)
- Install whisper.cpp; download **Tiny** and **Base** only. Verify Small/Medium/Large show the correct DISK_FULL message
  if space is short (don't download them).
- Use the public 1:57 test video from Phase 1 (re-download in a test project) and, if disk allows, one ~5-minute public
  speech clip. Transcribe with Tiny and Base, Metal on. Also run Base once with GPU disabled (`--no-gpu` /
  `-ng` via additionalArgs) to prove the Metal speedup.
- **Report M1 numbers:** whisper.cpp build time, model download speed, audio extract time, transcription wall time and
  realtime factor (audio seconds ÷ wall seconds) for Tiny-Metal, Base-Metal, Base-CPU; peak RSS of whisper-cli if you can
  read it (`/usr/bin/time -l`); the Metal log line.
- Check word timestamps look right: print 10 sample words with times, and spot-check 3 against the video.
- Unit tests: line grouping, SRT approximation to words, TXT/SRT writers, model-state reducer, R1.1, R1.2, installer
  test, drop-path test. Keep all 134 existing tests green.
- Delete test projects via the app afterwards; keep the Tiny and Base models cached; report free disk at the end.

## Acceptance checklist (Claude verifies)
- [ ] R1.1, R1.2 done with tests; Phase 1 question items done.
- [ ] Whisper engine installs from the app with logs; Metal confirmed in logs and badge.
- [ ] 6 model cards in v3 layout; Tiny/Base download, cache, select, delete; big models hit preflight correctly.
- [ ] Transcription runs with live logs/progress, cancel cleans up, results persist across restart.
- [ ] `words.json` has real word-level times; SRT/TXT downloads work; SRT upload works with approximate badge.
- [ ] Remove resets the step and re-locks later steps; → Clips JSON unlocks after success.
- [ ] Output panel smooth with 5,000 lines; search works.
- [ ] M1 timing table in the report (Tiny-Metal, Base-Metal, Base-CPU).
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_2.md`; add `P2` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F2.x / R1.x; push to `main`; tag `phase-2-done`; push the tag.
3. Write `docs/reports/PHASE_2_REPORT.md` (HANDOFF template, with the M1 timing table and all commit hashes). Commit,
   push. Update `handoff-state.json` (`lastReportPhase: 2`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted the Phase 1 report), first line `CLIPFORGE_REPORT phase=2`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P3` (or `id=P2-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P2