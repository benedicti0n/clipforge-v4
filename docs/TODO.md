# ClipForge v4 — TODO

The coding agent ticks items (`- [x]`) in the same commit that completes them. Claude may add items under
"Review findings" after each phase review.

## Phase 0 — Foundations
- [x] Scaffold electron-vite (React + TS) app; strict tsconfig; path aliases `@shared`, `@renderer`, `@remotion`
- [x] Tailwind v4 + shadcn/ui setup; v3 dark theme tokens (bg, card, border, accent indigo); light theme toggle
- [x] eslint + prettier + vitest; scripts: `dev`, `build`, `typecheck`, `lint`, `test`
- [x] `src/shared/ipc-contract.ts` typed channels + zod; preload exposes `window.api`; main IPC router validates input
- [x] `paths.ts` (userData, workspace, output); SettingsStore (`settings.json`, zod, defaults, migration version)
- [x] SecretStore with safeStorage (API stubs used in Phase 3)
- [x] ProjectStore: create / list recent / open / rename / delete; `project.json` schema; step status helpers
- [x] JobManager: start, progress, log ring buffer, cancel, events to renderer; demo "sleep job" for testing
- [x] MediaServer on 127.0.0.1 random port, token, HTTP range; `api.media.url(path)`
- [x] Doctor: ffmpeg, ffprobe, yt-dlp, `xcode-select -p`, whisper.cpp present, free disk; UI panel with fix hints
- [x] Stepper shell: 5 pill tabs, lock/done/running/error states, step placeholders, project switcher header
- [x] Logs drawer + floating buttons (open project folder, theme)
- [x] `time.ts` (parse/format `HH:MM:SS,mmm`, ms math) + `srt.ts` (parse/serialize) with unit tests and fixtures
- [x] README dev setup (Node 22, `brew install ffmpeg yt-dlp`, `xcode-select --install`)

## Phase 1 — Source
- [x] Drop zone + file picker; copy/reference per setting with progress for big files
- [x] ffprobe service + `meta.json`; info card; preview via MediaServer
- [x] YouTube URL validation; yt-dlp service (managed binary or Homebrew), progress parsing, cancel, metadata JSON
- [x] yt-dlp update button
- [x] Replace/remove source → confirm → reset downstream steps

## Phase 2 — Transcription
- [x] whisper.cpp install via `installWhisperCpp` (pinned version) with log streaming
- [x] Model cards (6) + download/delete/cached state + open folder
- [x] ffmpeg → 16 kHz WAV
- [x] `transcribe()` with tokenLevelTimestamps, onProgress, AbortController, language
- [x] `toCaptions` → words.json; segment grouping → SRT/TXT
- [x] Output panel (virtualized, search); TXT/SRT download; SRT upload + word approximation; remove cache

## Phase 3 — Clips JSON
- [x] SecretStore keys UI (add/select/delete/test)
- [x] OpenRouter client: models (24 h cache), streaming chat, usage, errors (401/402/429/5xx)
- [x] Bible prompts in `resources/prompts/` (short/medium/long v1) + contract file; custom prompt CRUD + import
- [x] Token/cost estimate + context warning
- [x] Parser: fences, slice, JSON.parse, jsonrepair, zod, semantic checks; fixtures incl. trailing-comma sample
- [x] Retry with fix-up; run history
- [x] Clips table: sort, filter, select, inline edit; JSON download/upload/remove; transcript drawer

## Phase 4 — Clip Studio (cut, preview, captions)
- [x] CutJob (videotoolbox, fallback libx264), padding, thumbnails
- [x] Remotion setup: pinned versions, `src/remotion` root, `ClipComposition`
- [x] Words → clip-relative captions; `createTikTokStyleCaptions` paging
- [x] 6 caption presets + animations; preset editor; custom preset save; default preset
- [x] Caption text edit; fine trim
- [x] Player integration in renderer via MediaServer URLs

## Phase 5 — Watermark, format, export
- [x] Watermark (image/text) + profiles
- [x] Aspect ratios + framing modes
- [x] render-worker (utilityProcess): bundle cache, selectComposition, renderMedia, progress, cancel
- [x] Export queue UI; output naming; open folder; apply-to-all

## Phase 6 — Humanized captions
- [x] Platform/tone/hashtag options; model picker
- [x] Humanized system prompt + JSON output schema + em-dash/cliché post-filter
- [x] Results editor with char limits, copy, regenerate; save `.captions.md`

## Phase 7 — Hardening
- [x] Long-video E2E (44 min CC lecture); record timings
- [x] Bug-fix pass from review findings; README final
- [ ] 1–2 h podcast stress test (later)

## Phase 8 — Cheap default model + first live run
- [x] Default `deepseek/deepseek-v4.1-flash` for Clips JSON and Captions; starred favorite
- [x] Budget guard ($0.05/request, $0.60/M prompt), budget-only picker, cheapest-first sort
- [x] 16k Clips / 4k Captions output caps; reasoning none for Clips, low for Captions
- [x] Live 44-min run: 5 clips + 2 caption sets; total spend under $0.05

## Phase 9 — Refinement pass 1
- [x] Whisper byte-accurate download progress and size verification
- [x] Type scale and minimum 12px text; 32px inputs
- [x] Remove max clips; v2 prompts; empty array valid
- [x] Fixed-height streaming response panel with auto-scroll
- [x] Source-based preview/export sync; shared caption timing
- [x] Watermark live preview, image roots, fonts, hash
- [x] Studio panel rebuild; Poppins 7% default
- [x] Export queue, header/dock progress, notification
- [x] Plain-text captions v2 parser and live run

## Review findings (added by Claude)
- [x] **R0.1** MediaServer roots restricted to workspace, output, watermarks and thumbnails; secrets/settings return 403.
- [x] **R0.2** IPC result envelopes preserved across contextBridge; renderer `call()` throws `ApiError` with code, with tests.
- [x] **R0.3** Disk preflight (`freeBytes` + `ensureFreeSpace` → `DISK_FULL`) with tests, used by write jobs.
- [x] **R1.1** YouTube size estimate uses requested formats / duration×tbr before the max-format fallback.
- [x] **R1.2** JobManager heavy flag queues heavy jobs and prevents concurrent heavy work, with queue/cancel tests.
