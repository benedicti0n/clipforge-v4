CLIPFORGE_REPORT phase=1

## Summary

Phase 1 delivers the **Source** step end to end, plus the three Phase 0 review follow-ups and the Node pin.
ClipForge now ingests a local video or a YouTube URL, stores it in the project with APFS clone / streamed-copy /
reference fallback rules, probes it with ffprobe, captures a VideoToolbox poster and YouTube thumbnail, and previews
the real file through the MediaServer. The real Source workspace replaces the Phase 0 placeholder: drag/drop, file
picker, YouTube progress/cancel, info card, replace/remove confirms, reference-mode safety and yt-dlp version/update
controls. All 134 tests pass; the test project used for verification was deleted to Trash (4.8 MB).

## Implemented (by feature ID)

- **R0.1 — MediaServer roots hardened.** Roots are now only workspaceDir, outputDir, `<userData>/watermarks` and
  `<userData>/thumbnails`; `settings.json`, `secrets.bin` and other userData files return 403 (tested). Reference-mode
  uploads outside those roots are served only through an explicit per-project file grant, never by widening roots.
- **R0.2 — Error envelopes preserved.** Preload returns the raw `{ ok, data | error }`; a tested renderer `call()`
  helper throws `ApiError` with the main-process code. All renderer API calls use it.
- **R0.3 — Disk preflight.** `src/main/services/disk.ts` exposes `freeBytes()`, `formatBytes()` and
  `ensureFreeSpace(path, neededBytes, margin=1 GiB)` throwing `AppError('DISK_FULL', …)` with a human message.
  Tests inject a fake free-space reader; every source write path uses it.
- **Node pin / preflight.** `.nvmrc` = 22, `engines.node` = `>=22 <23`, and `scripts/preflight.mjs` runs on
  `predev`/`pretest`/`prebuild`. Under Node 26 `npm run dev` exits 1 with a clear Node 22 + arm64 message.
- **Folder picker test.** Picker logic is decoupled and tested with an injected fake `showOpenDialog` (selected and
  cancelled paths, fallback default).
- **F1.1 — Upload.** Real drop zone (whole step card) + hidden file input using `webUtils.getPathForFile` for the
  real path; accepted formats MP4/MOV/M4V/MKV/WebM; unsupported types rejected by main-side inspection; >4 GB warns.
  Copy mode tries `COPYFILE_FICLONE` on the same volume (measured 1–4 ms, no extra space), otherwise streams with
  progress or automatically falls back to reference mode when free space is insufficient. Destination is
  `<project>/source/source.<ext>`; `uploadModeUsed` is recorded in `project.json`.
- **F1.2 + F1.3 — YouTube.** URL validation via URL parsing (watch, youtu.be, m.youtube.com, Shorts; playlist-only
  rejected), yt-dlp metadata fetch, disk preflight, H.264 ≤1080p + AAC format selector, `--no-playlist`,
  `--merge-output-format mp4`, machine-readable progress (percent/size/speed/ETA), live logs, cancel that kills the
  process group and removes `.part`/fragment files, metadata saved to `source/meta.json`, thumbnail downloaded.
- **F1.4 — Probe + preview.** `ffprobe` JSON parser (duration, resolution, fps from `avg_frame_rate`, codecs,
  bitrate, rotation, size) with a recorded fixture and tests; `project.source` + `meta.json`; info card, poster via
  `ffmpeg -ss 1 -hwaccel videotoolbox` (software fallbacks), real `<video>` preview via `api.media.url()`, AV1/VP9
  M1 note, and Source = done → Transcription unlocked.
- **F1.5 — Replace / remove.** Confirm dialogs, replace picker, remove deletes only ClipForge-created source files,
  clears `source`/`uploadModeUsed`, and re-locks later steps. Reference-mode remove never touches the original.
- **F1.6 — yt-dlp management.** Homebrew first, then PATH, then `<userData>/bin/yt-dlp`; version in the Source footer
  and Doctor; managed install downloads official `yt-dlp_macos`, chmods, verifies `--version`; managed update runs
  `yt-dlp -U`; Homebrew update is a copyable `brew upgrade yt-dlp` command (never run by the app).
- **Source UI.** v3-style header/status, real drop zone, YouTube card, local-first card, job progress banner with
  Cancel/Logs, source preview + detail rows, Continue, replace/remove, and yt-dlp footer. Verified with live UI.

## Not done / partially done

- **Drag/drop was not driven with a real OS drag.** The file-input path through `webUtils.getPathForFile` was used
  for uploads and works; the drop handler uses the same path extraction. Native drag automation was not available.
- **yt-dlp install and managed `-U` were not exercised** because Homebrew already provides yt-dlp on this Mac. The
  Homebrew update command/copy path was exercised. Install code is implemented but unverified end-to-end.
- **Streamed-copy fallback was not exercised** because the same-volume APFS clone succeeded. The decision function
  and DISK_FULL path are unit tested.
- **Native folder-picker selection** is covered by the injected-dialog test; the native panel itself was not driven
  by UI automation on this unattended Mac.
- **Disk is still tight:** 2.7 GB free (99% used) after deleting the 4.8 MB test project; Doctor warns.

## Commits

| Hash (short) | Message |
|---|---|
| `5e7689c` | chore(node): pin Node 22 with arm64 preflight and start P1 (R0) |
| `e1d1f61` | fix(media): restrict MediaServer roots to projects, output and assets (R0.1) |
| `79bad57` | fix(ipc): keep result envelopes in preload and throw typed ApiError in renderer (R0.2) |
| `2293a9f` | feat(disk): add free-space preflight with DISK_FULL errors (R0.3) |
| `0099004` | test(ipc): cover folder picker with an injected dialog (R0) |
| `948d500` | feat(source): ingestion backend — uploads, YouTube, ffprobe, posters, yt-dlp (F1.1–F1.6) |
| `65b6136` | feat(source): source step UI with drop zone, YouTube, preview and replace/remove (F1.1–F1.5) |
| `0b9bf2f` | docs(source): mark F1.1–F1.6 and Phase 1 tasks complete |

Tag: `phase-1-done` → `0b9bf2fbddddf57ad8a4dc8f6881d044d6597f57aaf6e032c9ba344fb0c29937`

The report/state commit follows; tag points at the completed code/docs commit as HANDOFF.md specifies.

## Files changed (key ones)

- `src/main/services/source/index.ts`, `source/upload.ts` — ingestion orchestration, APFS clone/streamed
  copy/reference fallback, meta.json, remove semantics, job runners.
- `src/main/services/ytdlp/index.ts`, `ytdlp/progress.ts` — binary resolution, metadata, format args, progress
  parser, download/cancel cleanup, thumbnail, install/update.
- `src/main/services/ffmpeg/probe.ts` — ffprobe parser, media probe and VideoToolbox poster with fallbacks.
- `src/main/services/disk.ts`, `process.ts`, `binaries.ts` — disk preflight, abortable process-group runner,
  executable lookup.
- `src/shared/schemas/source.ts`, `youtube.ts`, `schemas/project.ts` — source metadata/status, YouTube validation,
  optional source probe fields and `uploadModeUsed`.
- `src/shared/ipc-contract.ts`, `ipc-api.ts`, `ipc-channels.ts`, `src/preload/index.ts` — source/yt-dlp channels,
  raw envelopes, `webUtils.getPathForFile`.
- `src/main/media-server.ts`, `src/main/index.ts` — restricted roots + explicit reference-file grants.
- `src/main/stores/project-store.ts`, `src/renderer/src/stores/app-store.ts` — source updates/clears, reference
  paths, source job adoption/refresh, yt-dlp state.
- `src/renderer/src/steps/source/SourceStep.tsx`, `App.tsx`, `logs-drawer.tsx` — the real Source workspace.
- Tests: `tests/ffprobe.test.ts`, `youtube-url.test.ts`, `ytdlp.test.ts`, `upload-strategy.test.ts`,
  `disk.test.ts`, `folder-picker.test.ts`, `api-helper.test.ts`, media-server/project-store additions and
  `tests/fixtures/ffprobe.json`.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **134 passed / 0 failed across 16 files
  in 984 ms** · `npm run build` pass.
- **Build:** main 96.98 kB in 185 ms; preload 3.79 kB in 8 ms; renderer 2,333 modules, CSS 75.31 kB, JS 1,323.93 kB
  in 1.60 s.
- **Preflight:** Node 22.23.5 arm64 → OK. Node 26.13.1 → exit 1 with
  `Node v26.13.1 found, need Node 22.x` and the PATH fix.
- **Upload / APFS clone:** 43 KB test MP4 through the real UI file input; clone 1–4 ms, no extra block usage;
  ffprobe 104–147 ms; poster 362 ms with VideoToolbox; preview played and seeked (2 s file, currentTime 1.5).
- **Reference mode:** `uploadModeUsed: "reference"`, source path stays `/tmp/...`, MediaServer served the external
  file with **200** via the explicit grant, and remove left the original file intact while clearing project state.
- **YouTube success:** public 1:57 test video (`youtube.com/watch?v=srVPLrmlBJY`, "What are Creative Commons
  Licenses?"): metadata **3100 ms**, download **3842 ms** for **4,919,621 bytes**, ffprobe **55 ms**, poster
  **294 ms**; `136+140` merged to MP4; **H.264 + AAC**, 1280×720, 25 fps, 336 kbps; thumbnail 71 KB; progress events
  at 8/10/32/53/72/76/80/88/96/100%, log speeds ~9.6–10 MB/s. `meta.json` and `thumbnail.jpg` written.
- **YouTube cancel:** cancelled mid-download after progress; job status `cancelled`, project back to Source = ready,
  and **zero files** left in `source/` (no `.part`, no `source.f136` fragments).
- **Preview:** YouTube video duration 117.098 s; `play()` worked, seek to 60 s worked; poster/thumbnail rendered via
  MediaServer.
- **Remove / replace:** remove confirm moved `source` to null and reset steps to Source ready + later locked; the
  replace confirm dialog opens; a replacement upload through the file input re-probed and stayed done.
- **Media security:** `settings.json`/`secrets.bin` requests → **403**; explicit reference file → **200**; wrong token
  → 404; outside root → 403; range requests still work.
- **Delete test project:** 4.8 MB project moved to macOS Trash via the app; `~/ClipForge/projects` is empty;
  `lastProjectId` cleared; Finder Trash listing confirms the project id. Disk afterwards: **2.7 GB free / 99% used**.
- **Doctor final:** ffmpeg 8.1.1, ffprobe 8.1.1, yt-dlp 2026.11.23 (Homebrew), Xcode CLT present, whisper.cpp
  warning (expected), disk warning 2.7 GB.

## Known issues / risks

- **Disk remains critically low (2.7 GB free).** Big files need cleanup before Whisper models/renders. Only
  ClipForge test artifacts were removed; no user files were touched.
- **Install/managed-update of yt-dlp unverified** because Homebrew yt-dlp is present. Code paths are isolated.
- **Streamed copy** and **OS drag/drop** are covered by logic tests / same code path but not end-to-end this run.
- **Folder-picker native UI** still depends on macOS; the helper is tested with an injected dialog.
- APFS clone detection uses `COPYFILE_FICLONE` (Node's `*_FORCE` is ENOSYS on this macOS). A same-volume clone is
  treated as cheap; cross-volume sources go through the streamed-copy decision.
- Reference mode grants the exact external file to MediaServer per project; grants clear when the project/source
  changes. This does not widen the four allowed roots.
- Test project is in Trash (not restored). Future phases start with an empty project list.
- Default shell Node is still 26; the preflight now blocks it clearly.

## Decisions made (not in the docs)

- Used `COPYFILE_FICLONE` plus a device-id check instead of `COPYFILE_FICLONE_FORCE` (ENOSYS on macOS) so the app
  follows the prompt's clone-first requirement and only streams on cross-volume clones.
- Extended `Source` with optional probe fields (`sizeBytes`, codecs, bitrate, rotation, poster/thumbnail paths) and
  added top-level `uploadModeUsed`; existing project.json files still parse via defaults.
- MediaServer keeps restricted roots and adds an exact-file grant for reference uploads instead of widening roots.
- Video browse uses a renderer file input + preload `webUtils.getPathForFile` (not a main-process dialog), which
  also made automated upload verification possible.
- Source jobs are job-typed (`source.upload`, `source.youtube`, `ytdlp.install`, `ytdlp.update`); completion refreshes
  the project via `projects:get`, then the step/status updates. Source never auto-advances; the user sees the explicit
  "Continue to Transcription" action.
- Cancelling a source job after a failed/aborted ingest returns Source to `ready` and removes `.part`/`source.fNNN`
  fragments; a previous source is preserved when a replacement download is cancelled.
- Homebrew-owned yt-dlp shows a copyable `brew upgrade yt-dlp`; the app never runs Homebrew.

## Questions for Claude

- Is the explicit reference-file MediaServer grant an acceptable way to keep R0.1 locked down while still previewing
  reference uploads?
- Do you want an injected-fetch test for the yt-dlp installer, or is the manual/installation caveat acceptable until
  a Mac without Homebrew yt-dlp is available?
- Should drag/drop get a UI-level test harness in Phase 2 (the hidden input path itself is already exercised)?

## Dependency versions added

No new npm packages. System tools used for verification: Homebrew ffmpeg/ffprobe **8.1.1**, Homebrew yt-dlp
**2026.11.23**. Existing stack unchanged: Electron 45.6.1, React 19.3.1, Vite 7.3.8, Tailwind 4.3.5, TypeScript
5.9.3, zod 4.6.7, zustand 5.1.0, vitest 5.1.2, Node 22.23.5 arm64.
