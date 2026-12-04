# ClipForge v4

ClipForge turns long podcasts and videos into single-topic clips you can post. It runs entirely on your Mac:
local media, local Whisper transcription, your own OpenRouter key for clip selection, and Remotion for the final
captioned exports.

This repository is the v4 rebuild. Phase 0 ships the desktop shell, typed IPC, project/settings storage, job
system, local media server and Doctor. Phase 1 adds the Source step: local uploads with APFS cloning, YouTube
downloads through yt-dlp, ffprobe metadata, poster/thumbnail capture and a local preview.

## Requirements

- macOS on Apple Silicon (M1 or newer). Node and Electron must run as `arm64` (no Rosetta).
- Node 22 LTS. `.nvmrc` pins 22 and `npm run dev/test/build` run `scripts/preflight.mjs`, which fails clearly on
  the wrong Node major or architecture.
- Homebrew tools:

```bash
brew install ffmpeg yt-dlp
xcode-select --install   # required later to build whisper.cpp
```

`yt-dlp` can also be installed automatically from the Source step into `~/Library/Application Support/ClipForge/bin`;
the Doctor screen checks both Homebrew and the managed binary and gives copyable fix commands.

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
| `npm run preflight` | Verify Node 22 + arm64 before running the app                       |

## Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Features](docs/FEATURES.md)
- [Roadmap](docs/ROADMAP.md)
- [TODO](docs/TODO.md)
- [Agent handoff loop](docs/HANDOFF.md)
- [Phase reports](docs/reports/)

## Apple Silicon notes

Electron and Node are installed as arm64. Source uploads use APFS clones when possible, ffprobe runs locally and
posters are captured with VideoToolbox hardware decode. Later phases use whisper.cpp with Metal, ffmpeg with
VideoToolbox and a Remotion render worker tuned for the M1. See `docs/reports/` for exact versions, timings and
verification numbers.
