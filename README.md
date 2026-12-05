# ClipForge v4

ClipForge turns long podcasts and videos into single-topic clips you can post. It runs entirely on your Mac:
local media, local Whisper transcription, your own OpenRouter key for clip selection, and Remotion for the final
captioned exports.

This repository is the v4 rebuild. Phase 0 ships the desktop shell, typed IPC, project/settings storage, job
system, local media server and Doctor. Phase 1 adds the Source step: local uploads with APFS cloning, YouTube
downloads through yt-dlp, ffprobe metadata, poster/thumbnail capture and a local preview. Phase 2 adds local
Whisper transcription with Metal, cached model cards, word-level timestamps, SRT/TXT export, SRT upload and a
virtualized transcript panel. Phase 3 adds the Clips JSON step: OpenRouter keys and live model picking, versioned clip
prompts plus custom prompts, streamed generation with cancel, robust parsing/validation with word-level snapping, an
editable clips table, JSON import/export and run history. Phase 4 adds Clip Studio: keyframe-aware stream-copy
cuts with a VideoToolbox fallback, a Remotion Player with word-synced caption presets, per-clip caption edits,
fine trim and automatic per-clip edit files. Phase 5 adds watermarks and profiles, five aspect ratios with
crop/pan, fit-blur and fit-black framing, and an export queue that renders verified MP4s through a Remotion
utilityProcess with a cached bundle and VideoToolbox encoding. Phase 6 adds the Humanized Captions step: per-clip
OpenRouter generation with structured outputs, a deterministic humanizer with one automatic rewrite, editable
platform results, history and paste-ready `.captions.md` files next to exports.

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

Whisper.cpp is built locally from the Transcription step (Metal is on by default on Apple Silicon) and models are
downloaded into `~/Library/Application Support/ClipForge/whisper.cpp/models`. Tiny is 75 MB and Base is 142 MB;
larger models need more free disk.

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
posters are captured with VideoToolbox hardware decode. Whisper.cpp is built with Metal and ffprobe/posters stay
local; later phases use ffmpeg VideoToolbox cuts and a Remotion render worker tuned for the M1. See
`docs/reports/` for exact versions, timings and verification numbers.
