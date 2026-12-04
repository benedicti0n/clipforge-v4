CLIPFORGE_PROMPT_BEGIN phase=1 id=P1

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 0 was reviewed and **accepted**
(nice work: clean IPC contract, solid MediaServer guard, honest report). This is **Phase 1 — Source (F1.1–F1.6)**,
plus a few small Phase 0 follow-ups.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md` (arm64, Metal, VideoToolbox, low memory, report timings).
- Use Homebrew **node@22** for every command: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete or move Ashesh's own files to free disk space.** Only clean up files you created for testing.

## Answers to your Phase 0 questions
1. Single foundation commit: accepted for Phase 0. From now on, small per-feature commits.
2. Node pin: **yes**. Add `.nvmrc` (`22`), `"engines": { "node": ">=22 <23" }`, and a `scripts/preflight.mjs` run by
   `predev`/`pretest`/`prebuild` that fails with a clear message if `process.version` is not 22.x or `process.arch`
   is not `arm64`.
3. Folder picker: **yes**, cover it with an integration test that injects a fake `dialog.showOpenDialog`.

## Phase 0 review follow-ups (do these first, one commit each)
- **R0.1 MediaServer roots too wide.** It currently serves all of userData, which includes `settings.json` and
  `secrets.bin`. Restrict roots to `workspaceDir`, `outputDir`, `<userData>/watermarks` and `<userData>/thumbnails`
  only. Add a test that `<userData>/secrets.bin` and `settings.json` return 403.
- **R0.2 Error codes lost across contextBridge.** Keep the envelope across the bridge: preload returns the raw
  `{ ok, data | error }`, and a renderer-side `call()` helper in `src/renderer/src/lib/api.ts` throws an `ApiError`
  with `code`. Renderer code uses the helper. Test the helper.
- **R0.3 Disk preflight utility.** `src/main/services/disk.ts` → `freeBytes(path)` (use `fs.statfs`) and
  `ensureFreeSpace(path, neededBytes, marginBytes = 1 GiB)` throwing `AppError('DISK_FULL', …)` with a human message
  ("Need 3.2 GB free, only 1.7 GB available on Macintosh HD"). Used by every job that writes big files from now on.
- Add these as ticked items under "Review findings" in `docs/TODO.md`.

## Phase 1 scope — Source step
Read `docs/FEATURES.md` F1.x and `docs/ARCHITECTURE.md` §4, §8 (paths), §12 (M1 table).

### F1.1 Upload
- Drop zone (whole step area, v3 style: dashed border, cloud icon, "Drag & drop your video here or click to browse")
  plus file picker. Accept mp4, mov, m4v, mkv, webm. Reject other types with a toast.
- Size: no hard limit; show the size; warn above 4 GB.
- **Copy mode (default): use APFS clone first**: `fs.copyFile(src, dst, fs.constants.COPYFILE_FICLONE)`. On APFS on the
  same volume this is instant and uses **no extra disk space** (important: this Mac has ~1.7 GB free). If clone isn't
  possible (different volume), run `ensureFreeSpace` and fall back to a streamed copy as a Job with progress.
- If the streamed copy won't fit on disk, **automatically switch to reference mode for this file** (unattended rule),
  show a toast explaining it, and record `uploadModeUsed: 'reference'` in project.json.
- Destination: `<project>/source/source.<ext>`.

### F1.2 + F1.3 YouTube download
- URL input + "Download" button. Validate youtube.com / youtu.be / m.youtube.com / youtube.com/shorts URLs (zod +
  URL parsing, no regex-only checks). Reject playlists unless a `v=` is present (then download only that video,
  `--no-playlist`).
- yt-dlp service (`src/main/services/ytdlp`): binary resolved via Doctor's lookup (Homebrew first, then
  `<userData>/bin/yt-dlp`). Spawn with arg arrays.
- **M1-friendly format selection:** prefer H.264 (avc1) video ≤1080p + AAC audio so VideoToolbox can decode it in
  hardware later (M1 has **no AV1 hardware decode**). Use
  `-f "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080][vcodec!^=av01]+ba/b[height<=1080]"`
  `--merge-output-format mp4`, `-o <project>/source/source.%(ext)s`, `--newline`, `--no-playlist`,
  `--progress-template` that prints machine-readable progress (percent, speed, eta, downloaded/total bytes).
- First run `yt-dlp -J --no-playlist <url>` to fetch metadata (title, channel, duration, thumbnail, filesize_approx) and
  **run `ensureFreeSpace` with the approx size before downloading**. If not enough space, fail the job with the
  DISK_FULL message (don't start the download).
- Progress bar with %, speed, ETA, size; Cancel kills yt-dlp (and its ffmpeg merge child: spawn with
  `detached: true` and kill the process group) and removes partial `.part` files.
- Save metadata to `<project>/source/meta.json`; download thumbnail to `<project>/source/thumbnail.jpg`.
- Parse progress in a pure function with unit tests using recorded yt-dlp output lines.

### F1.4 Probe + preview
- `ffprobe -v error -print_format json -show_format -show_streams` → duration, width, height, fps (from
  `avg_frame_rate`), video codec, audio codec, bitrate, rotation. Pure parser with unit tests on a recorded JSON fixture.
- Save into `project.source` and `source/meta.json`.
- Info card: thumbnail (YouTube) or first-frame poster (`ffmpeg -ss 1 -frames:v 1` → `<project>/source/poster.jpg`,
  use `-hwaccel videotoolbox`), title, duration, resolution, fps, codecs, size, origin (upload / YouTube URL).
- Preview with a plain HTML video element via `api.media.url()` (MediaServer). Add `media-src` for the MediaServer origin
  to the CSP.
- If the video codec is AV1 or VP9, show a note: "This codec has no hardware decode on M1; cutting will be slower."
- On success: mark step `source` = `done`, unlock Transcription, show "→ Transcription" button.

### F1.5 Replace / remove source
- "Replace source" and "Remove source" buttons → confirm dialog → delete `<project>/source/*` (files ClipForge created
  only; in reference mode never delete the original), clear `project.source`, reset all later steps to locked.
  Since Ashesh is away, this confirm dialog is only for interactive use; tests drive the store directly.

### F1.6 yt-dlp management
- If yt-dlp is missing from Homebrew and from `<userData>/bin`: "Install yt-dlp" button downloads the official
  **`yt-dlp_macos`** universal binary from the GitHub latest release to `<userData>/bin/yt-dlp`, `chmod +x`, verify
  `--version` runs.
- "Update yt-dlp": if managed binary → `yt-dlp -U`; if Homebrew → show `brew upgrade yt-dlp` as a copyable command
  (don't run brew yourself).
- Show the yt-dlp version in the Source step footer and in Doctor.

## Testing on this Mac (low disk!)
- Use a **short** public test video for YouTube (≤ 3 minutes, e.g. search yt-dlp for a Creative Commons sample with
  `ytsearch1:"creative commons short video"` only for testing, or any short public clip) and a small local mp4 for upload.
- Measure and report: metadata fetch time, download speed, probe time, poster time, clone vs stream copy time.
- Delete your test projects (via the app's delete → Trash, then tell the report how much space they used) when done.
- Unit tests: URL validation, progress parser, ffprobe parser, disk preflight math, reference-mode fallback decision,
  replace/remove step reset. Keep all 89 existing tests green.

## Acceptance checklist (Claude verifies)
- [ ] R0.1–R0.3 done with tests; Node preflight works (`npm run dev` with Node 26 fails clearly).
- [ ] Upload: drop/browse works, APFS clone used on same volume (report timing), info card + preview play and seek.
- [ ] YouTube: metadata + live progress + cancel (no leftover `.part`) + success with meta.json and thumbnail.
- [ ] Format selected is H.264 + AAC mp4 when available (report the ffprobe codec of your test download).
- [ ] DISK_FULL path tested (unit test with a fake `freeBytes`).
- [ ] Replace/remove resets later steps.
- [ ] Step `source` → `done` unlocks Transcription.
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_1.md`; add `P1` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F1.x / R0.x; push to `main`; tag `phase-1-done`; push the tag.
3. Write `docs/reports/PHASE_1_REPORT.md` (HANDOFF template, including **M1 performance timings** and all commit
   hashes). Commit and push. Update `handoff-state.json` (`lastReportPhase: 1`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session, first line
   `CLIPFORGE_REPORT phase=1`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P2` (or `id=P1-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P1