# AGENTS.md — rules for coding agents in clipforge-v4

You are building **ClipForge v4**, a macOS (Apple Silicon M1) Electron + React + Remotion desktop app.
A Claude planning session writes the plan and reviews your work; you build it phase by phase.

## Read first, every phase

1. `docs/HANDOFF.md` — the report → 10-minute timer → next prompt loop. **Follow it at the end of every phase.**
2. `docs/ARCHITECTURE.md` — stack, process model, folder layout, data formats. Do not deviate without writing the
   reason under "Decisions made" in your report.
3. `docs/FEATURES.md` — feature IDs (F0.1 …). Reference them in commits and reports.
4. `docs/ROADMAP.md` and `docs/TODO.md` — what belongs to the current phase. Do not build future phases early.

## Hard rules

- **LLM access is OpenRouter only.** No Gemini, OpenAI, or Anthropic SDKs.
- **The clips JSON contract (ARCHITECTURE §6) is fixed.** Never add, rename, or drop fields in `clips.json`.
- All `remotion` / `@remotion/*` packages pinned to the **same exact version** (no `^`).
- Renderer never touches fs or child processes; everything through typed IPC (`src/shared/ipc-contract.ts`), validated with zod.
- Spawn child processes with argument arrays, never shell strings.
- TypeScript strict; no `any` without a comment explaining why.
- Before every commit: `npm run typecheck && npm run lint && npm test` all pass.
- Conventional commits, small and focused, referencing feature IDs: `feat(source): YouTube download progress (F1.2)`.
- Push to `main`. Tag the end of each phase as described in HANDOFF.md. Never force-push or rewrite history.
- Tick items in `docs/TODO.md` and update statuses in `docs/FEATURES.md` in the same commit that completes them.
- Report honestly: if you did not run or test something, say so in the report.
- Never commit secrets, API keys, downloaded models, videos, or `node_modules`.

## Autonomy (runs unattended overnight)

- Ashesh is **not present** while phases run. Never stop to ask Ashesh a question and never wait for a human choice.
- Whenever there is a choice (a library, an approach, a CLI prompt, an interactive installer option, a scaffold
  question), **take the recommended / default option** and continue. Use non-interactive flags (`--yes`, `-y`,
  `--defaults`) wherever they exist.
- If something is truly blocked (a missing system tool, a failing download), work around it, finish everything else in
  the phase, and record the blocker under "Known issues" in the report. Do not stop the loop.
- Write every choice you made under "Decisions made" in the report so Claude can review it.

## Apple Silicon (M1) performance mandate

ClipForge targets Mac M-series chips, especially the **M1**. Prefer whatever is fastest on that hardware:

- **arm64 native everything**: Node arm64, Electron arm64, Homebrew in `/opt/homebrew`. Never run under Rosetta.
- **Whisper**: whisper.cpp built with **Metal** (default on Apple Silicon) and Core ML/ANE where available; flash
  attention on; thread count = performance cores (M1: 4) unless measured otherwise.
- **Video encode/decode**: **VideoToolbox** hardware (`h264_videotoolbox` / `hevc_videotoolbox`, `-hwaccel videotoolbox`)
  for ffmpeg cuts; fall back to `libx264 -preset veryfast` only on failure.
- **Remotion render**: `hardwareAcceleration: 'if-possible'` (VideoToolbox) in `renderMedia`, `concurrency` tuned to the
  core count (start with 4 on M1 and measure), JPEG frames, reuse one cached bundle, `OffthreadVideo` on the original source
  with `trimBefore` (pre-cut files are only a codec fallback).
- **Memory**: M1 machines often have 8–16 GB unified memory. Stream files, never load whole videos into memory; run
  one heavy job at a time (whisper, cut or render) by default.
- **UI**: virtualize long lists (transcript, clips), keep the main process free of heavy work, throttle progress events.
- Measure: every phase report includes timings for its heavy operations on the M1.

## Environment

- Mac M1, Node 22 LTS, npm. System tools via Homebrew: `ffmpeg`, `yt-dlp`. Xcode Command Line Tools for whisper.cpp.
- Run the app with `npm run dev`.
