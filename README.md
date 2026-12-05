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

| Script                    | What it does                                                        |
| ------------------------- | ------------------------------------------------------------------- |
| `npm run dev`             | electron-vite dev server + Electron app                             |
| `npm run build`           | typecheck, then build main, preload and renderer                    |
| `npm run typecheck`       | TypeScript strict checks for main/preload/tests and renderer/shared |
| `npm run lint`            | ESLint (typescript-eslint + react-hooks)                            |
| `npm test`                | Vitest unit/integration tests                                       |
| `npm run format`          | Prettier write                                                      |
| `npm run preflight`       | Verify Node 22 + arm64 before running the app                       |
| `npm run bundle:remotion` | Build the Remotion composition bundle for packaging                 |
| `npm run dist:mac`        | Build an unsigned arm64 DMG + ZIP with electron-builder             |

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

## Install the unsigned prototype

The prototype is built with **electron-builder** for **arm64 only** (`npm run dist:mac`). The DMG is ad-hoc signed,
not notarized. macOS may block the first launch; either right-click the app and choose **Open**, or remove the
quarantine flag:

```bash
xattr -dr com.apple.quarantine /Applications/ClipForge.app
open /Applications/ClipForge.app
```

The packaged app expects the same Homebrew `ffmpeg`/`ffprobe`/`yt-dlp` tools and builds Whisper locally on first use.
Chrome Headless Shell is downloaded into `~/Library/Application Support/ClipForge/remotion-browser` on the first export.
The Remotion composition bundle is built at package time and shipped inside the app; the dev app still uses a
content-hashed cache in `~/Library/Application Support/ClipForge/remotion-bundle`.

## First-run checklist

1. Open **Doctor** (stethoscope in the header) and fix any missing tools. The disk warning is expected on a full Mac.
2. Go to **Transcription**, install the Whisper engine, download a model (Tiny for a quick test, Base/Small for real work).
3. Add an OpenRouter key in **Clips JSON** (or import `OPENROUTER_API_KEY` from the environment). The cheap
   `deepseek/deepseek-v4.1-flash` model is preselected and starred.
4. Create a project, add a source, transcribe, generate clips, open **Clip Studio**, then **Captions**, then **Export**.
5. In **Export**, press **Export all clips**. Output lands in `PROJECT / WATERMARK_PROFILE / CLIP / CLIP.mp4 + CLIP_caption.txt`.

The **Settings → AI budget** section caps spend: a request estimated above `$0.05` is blocked until you press
**Allow once**, and the model picker hides models above `$0.60/M` prompt tokens by default (favorites and the current
model stay visible). Clips JSON and Captions have separate output caps (16,000 / 4,000 tokens).

## Troubleshooting

- **Disk full**: Clip Studio and exports preflight free space. Remove old exports/models you created; the app never
  deletes your own videos. The Doctor shows the current free space.
- **yt-dlp errors**: use the Source step's update button; YouTube changes often. The Doctor shows the resolved binary.
- **Whisper is slow**: make sure the Metal build is selected and Tiny/Base is cached; Small/Medium need more disk and time.
- **Exports are slow or fail**: the app prefers VideoToolbox; if hardware encoding fails it retries with libx264. Check
  the job log for the encoder line. Fit-blur renders two video layers and is slower.
- **Fonts look plain**: Google Fonts need internet on first use; cached fonts still render offline after loading.
- **OpenRouter errors**: 401 means a bad key, 402 means no credits, 429 is rate limiting. Keys are encrypted locally.
- **Chrome download fails**: free ~300 MB and retry the export; packaged builds install it under app data, not the app bundle.

## Known limitations

- The prototype is unsigned/not notarized; Gatekeeper needs the manual Open/quarantine step above.
- `resources/prompts` and the built-in prompt contract are intentionally read-only.
- The render worker is shipped inside the app bundle; a packaged app still downloads Chrome Headless Shell on first export.
- There is no cloud sync, no mobile app, and no automatic updates yet.
