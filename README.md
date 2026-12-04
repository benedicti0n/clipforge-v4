# ClipForge v4

ClipForge turns long podcasts and videos into single-topic clips you can post. It runs entirely on your Mac:
local media, local Whisper transcription, your own OpenRouter key for clip selection, and Remotion for the final
captioned exports.

This repository is the v4 rebuild. Phase 0 ships the desktop shell, typed IPC, project/settings storage, job
system, local media server and Doctor.

## Requirements

- macOS on Apple Silicon (M1 or newer). Node and Electron must run as `arm64` (no Rosetta).
- Node 22 LTS (`node -v` should print `v22.x`).
- Homebrew tools:

```bash
brew install ffmpeg yt-dlp
xcode-select --install   # required later to build whisper.cpp
```

`yt-dlp` is only needed when Phase 1 lands; the Doctor screen checks it and gives copyable fix commands.

## Run it

```bash
npm install
npm run dev
```

The app opens at 1440×960. Data lives in `~/Library/Application Support/ClipForge`, projects in
`~/ClipForge/projects`, and finished media will go to `~/ClipForge/output` (both configurable in Settings).

## Scripts

| Script              | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `npm run dev`       | electron-vite dev server + Electron app                             |
| `npm run build`     | typecheck, then build main, preload and renderer                    |
| `npm run typecheck` | TypeScript strict checks for main/preload/tests and renderer/shared |
| `npm run lint`      | ESLint (typescript-eslint + react-hooks)                            |
| `npm test`          | Vitest unit/integration tests                                       |
| `npm run format`    | Prettier write                                                      |

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Features](docs/FEATURES.md)
- [Roadmap](docs/ROADMAP.md)
- [TODO](docs/TODO.md)
- [Agent handoff loop](docs/HANDOFF.md)
- [Phase reports](docs/reports/)

## Apple Silicon notes

Electron and Node are installed as arm64. Later phases use whisper.cpp with Metal, ffmpeg with VideoToolbox and a
Remotion render worker tuned for the M1. Phase 0 only establishes the shell and services; see
`docs/reports/PHASE_0_REPORT.md` for the exact versions and verification numbers.
