# ClipForge v4 — Architecture

ClipForge is a local-first macOS desktop app (target: Apple Silicon M1) that turns a long podcast or video into
single-topic, viral-worthy clips. It is a 5-step stepper:

1. **Source** — upload a video file or paste a YouTube link (downloaded with yt-dlp).
2. **Transcription** — local Whisper (whisper.cpp, Metal) with 6 cacheable models, live logs, word-level timestamps.
3. **Clips JSON** — send the transcript + "Bible" prompt to any LLM through **OpenRouter**, get back a validated clips array.
4. **Clip Studio** — clips are auto-cut from the source, previewed and styled in a **Remotion** editor (caption presets,
   watermark, aspect ratio), then exported to the output folder.
5. **Humanized Captions** — per selected clip, generate human-sounding social post captions (titles, descriptions,
   hashtags) through OpenRouter.

Everything runs on the user's Mac. The only network calls are: yt-dlp (YouTube), model/binary downloads, and OpenRouter.

---

## 1. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Shell | **Electron** (latest stable) via **electron-vite** | Remotion's renderer and bundler are Node libraries; Electron gives us Node + Chromium with no sidecar. |
| UI | **React 19 + TypeScript (strict)** | Remotion compositions are React, so UI and video share one language and one component model. |
| Styling | **Tailwind CSS v4** + **shadcn/ui** (Radix) + **lucide-react** icons | Fast to build, matches the v3 look. |
| State | **zustand** (UI state) + project files on disk (source of truth) | Simple; projects survive restarts. |
| Validation | **zod** | Shared schemas for IPC, clips JSON, settings. |
| JSON repair | **jsonrepair** | LLM output tolerance (trailing commas, code fences). |
| Video tools | **ffmpeg / ffprobe** (system, Homebrew) | Cutting, audio extraction (16 kHz WAV), probing. |
| Downloader | **yt-dlp** (standalone macOS binary managed by the app, or Homebrew) | YouTube download with progress. |
| Transcription | **whisper.cpp** via **@remotion/install-whisper-cpp** | Installs whisper.cpp, downloads models, `transcribe()` with token-level timestamps, `toCaptions()` output that plugs straight into Remotion. Metal is on by default on Apple Silicon builds. |
| Video editor | **Remotion**: `remotion`, `@remotion/player`, `@remotion/captions`, `@remotion/bundler`, `@remotion/renderer`, `@remotion/google-fonts` | Live preview in the app with `<Player>`, final render with `renderMedia()`. **All `remotion`/`@remotion/*` packages must be pinned to the same exact version.** |
| LLM | **OpenRouter** REST (`https://openrouter.ai/api/v1`) via `fetch` | One gateway for every model. No Gemini SDK, no other providers. |
| Secrets | Electron **safeStorage** | OpenRouter keys encrypted with the macOS keychain. |
| Tests | **vitest** (+ @testing-library/react where useful) | Pure modules are unit tested. |
| Lint/format | eslint + prettier | `npm run lint`, `npm run typecheck`, `npm test` gate every commit. |

Package manager: **npm**. Node **22 LTS**. Remotion license note: free for individuals and companies of up to 3 people;
larger teams need a company license.

---

## 2. Process model

```
┌─────────────────────────── Electron main process (Node) ───────────────────────────┐
│  IPC router (typed, zod-validated)                                                  │
│  JobManager ── spawns & tracks long jobs, streams progress/logs, supports cancel     │
│   ├─ DownloadJob     → yt-dlp child process                                         │
│   ├─ ProbeJob        → ffprobe                                                       │
│   ├─ AudioJob        → ffmpeg → 16 kHz mono WAV                                     │
│   ├─ WhisperJob      → @remotion/install-whisper-cpp transcribe()                    │
│   ├─ ModelJob        → downloadWhisperModel() / delete                              │
│   ├─ LlmJob          → OpenRouter streaming chat completion                         │
│   ├─ CutJob          → ffmpeg per clip                                               │
│   └─ RenderJob       → utilityProcess "render-worker" (Remotion bundle + renderMedia)│
│  MediaServer  ── 127.0.0.1:<random port>, token-protected, HTTP range support,      │
│                  serves files from the projects + assets folders                    │
│  SettingsStore, SecretStore (safeStorage), ProjectStore                             │
└───────────────▲───────────────────────────────────────────────▲────────────────────┘
                │ contextBridge (window.api)                     │ job events
┌───────────────┴────────────── Renderer (React) ───────────────┴────────────────────┐
│  Stepper shell · Step 1..5 screens · Remotion <Player> preview · zustand stores     │
└─────────────────────────────────────────────────────────────────────────────────────┘
┌──────────────────────── render-worker (utilityProcess, Node) ───────────────────────┐
│  @remotion/bundler bundle(src/remotion/index.ts) (cached per app version)            │
│  @remotion/renderer selectComposition + renderMedia → output folder, progress events │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

Rules:
- The renderer **never** touches the filesystem or spawns processes. Everything goes through `window.api`.
- Every long operation is a **Job** with `id`, `type`, `status` (`queued|running|done|failed|cancelled`), `progress` (0..1),
  `logs` (ring buffer), `result`, `error`. Renderer subscribes via `api.jobs.onEvent`.
- Remotion rendering runs in a separate `utilityProcess` so webpack/bundling and Chrome Headless Shell never block the main
  process, and so the main process stays small for packaging later.
- Both the in-app `<Player>` and the render worker load media through the **MediaServer** URL
  (`http://127.0.0.1:<port>/media/<token>/<relative-path>`), so preview and render see exactly the same inputs.

---

## 3. Repository layout

```
clipforge-v4/
├─ AGENTS.md                    # rules for the coding agent (OpenCode)
├─ docs/
│  ├─ ARCHITECTURE.md  FEATURES.md  ROADMAP.md  TODO.md  HANDOFF.md
│  ├─ prompts/PHASE_N.md        # each phase prompt, committed by the agent when it starts the phase
│  └─ reports/PHASE_N_REPORT.md # each phase report, committed at phase end
├─ resources/
│  ├─ prompts/                  # built-in "Bible" prompts (markdown) + clips JSON contract
│  └─ fonts/ watermark-samples/
├─ src/
│  ├─ main/                     # Electron main
│  │  ├─ index.ts  ipc/  jobs/  services/ (ytdlp, ffmpeg, whisper, openrouter, cutter, render)
│  │  ├─ stores/ (settings, secrets, projects)  media-server.ts  doctor.ts  paths.ts
│  ├─ preload/index.ts          # contextBridge → window.api (typed)
│  ├─ shared/                   # imported by main, renderer, remotion, worker
│  │  ├─ ipc-contract.ts  schemas/ (clip, project, settings, captions)  time.ts  srt.ts  words.ts
│  ├─ renderer/                 # React app
│  │  ├─ App.tsx  stepper/  steps/{source,transcription,clips-json,studio,captions}/  components/ui/  stores/
│  ├─ remotion/                 # compositions (used by Player and by render-worker)
│  │  ├─ index.ts (registerRoot)  Root.tsx  ClipComposition.tsx  captions/  presets/  watermark/
│  └─ render-worker/index.ts
├─ tests/ (fixtures: sample.srt, sample-words.json, sample-clips.json, bad-clips.json)
└─ package.json  electron.vite.config.ts  tsconfig*.json  vitest.config.ts
```

---

## 4. Data on disk

```
~/Library/Application Support/ClipForge/        (app.getPath('userData'))
├─ settings.json                 # non-secret settings
├─ secrets.bin                   # safeStorage-encrypted OpenRouter keys
├─ bin/yt-dlp                    # managed binary (if not using Homebrew)
├─ whisper.cpp/                  # installWhisperCpp() target
│  └─ models/ggml-<model>.bin    # cached models
├─ prompts/custom/*.md           # user prompts
├─ watermarks/*                  # uploaded watermark images
├─ remotion-bundle/<appVersion>/ # cached Remotion bundle
└─ logs/

~/ClipForge/projects/<projectId>/               (configurable "workspace")
├─ project.json                  # Project (schema below), step statuses
├─ source/source.mp4             # original (uploaded copy or yt-dlp download)
├─ source/meta.json              # ffprobe + YouTube metadata (title, channel, url, thumbnail)
├─ audio/audio-16k.wav
├─ transcript/transcript.srt     # segment-level (display, LLM input, export)
├─ transcript/words.json         # word-level Caption[] (startMs, endMs, text, confidence)
├─ transcript/transcript.txt
├─ llm/runs/<runId>.json         # request meta, raw response, usage, cost, model
├─ clips/clips.json              # canonical validated array (see §6)
├─ clips/raw/<NN>-<slug>.mp4     # ffmpeg cuts
├─ clips/edits/<clipId>.json     # per-clip studio settings (preset, watermark, crop, trims)
└─ captions/<clipId>.json        # humanized captions output

~/ClipForge/output/<project-slug>/              (configurable output folder)
├─ <NN>-<slug>.mp4               # final rendered clip
└─ <NN>-<slug>.captions.md       # humanized captions (step 5)
```

Upload mode: by default **copy** the file into the project (safe); setting allows **reference in place** for huge files.

---

## 5. Core types (src/shared/schemas)

```ts
type StepId = 'source' | 'transcription' | 'clips' | 'studio' | 'captions';
type StepStatus = 'locked' | 'ready' | 'running' | 'done' | 'error';

interface Project {
  id: string; name: string; createdAt: string; updatedAt: string;
  source: { kind: 'upload' | 'youtube'; path: string; url?: string; title?: string;
            durationMs: number; width: number; height: number; fps: number } | null;
  transcription: { model: WhisperModel; language: string | 'auto'; srtPath: string;
                   wordsPath: string | null; origin: 'whisper' | 'uploaded-srt' } | null;
  clipsRunId: string | null;
  steps: Record<StepId, StepStatus>;
}

type WhisperModel = 'tiny' | 'base' | 'small' | 'medium' | 'large-v2' | 'large-v3';

interface Word { text: string; startMs: number; endMs: number; confidence: number | null } // = Remotion Caption
```

---

## 6. The clips JSON contract (must stay exactly this shape)

The LLM must return **only** a JSON array:

```json
[
  {
    "startTime": "HH:MM:SS,mmm",
    "endTime": "HH:MM:SS,mmm",
    "totalDuration": "HH:MM:SS,mmm",
    "topic": "Clear specific topic being discussed",
    "transcriptionPart": "EXACT verbatim text from the transcript between startTime and endTime. Do not summarize or rewrite.",
    "viralityScore": 9,
    "valueScore": 10,
    "contentType": "business",
    "viewerValue": "One sentence explaining the practical insight or value the viewer gets."
  }
]
```

> ⚠️ The sample in the original brief had a trailing comma after `"viewerValue": "..."`. That is **invalid JSON**.
> The contract text sent to the LLM must use the corrected version above. The parser still tolerates trailing commas
> (via jsonrepair) because models sometimes add them.

Pipeline: `raw text → strip markdown fences / leading prose → slice first "[" .. last "]" → JSON.parse → on failure
jsonrepair → zod validate each item → semantic checks → save canonical clips.json`.

Semantic checks (warnings shown per clip, never silently dropped):
- `startTime < endTime`, both within the source duration.
- `totalDuration` equals `endTime - startTime` (±1 s). If not, recompute and flag.
- Scores are integers 1–10.
- `transcriptionPart` overlaps the transcript text in that window (normalized token overlap ≥ 0.6) — else flag "possibly paraphrased".
- Duration matches the chosen length bucket: **short 2–5 min**, **medium 5–10 min**, **long 10+ min**.
- Overlapping clips flagged.

If the whole response fails validation, the app offers **Retry with fix-up** (sends the error list back to the same model once).

App-only fields (`id`, `index`, `selected`, `warnings`) live in a wrapper, so the saved clips.json stays the exact contract:
`clips/clips.json` = the array; `clips/clips.meta.json` = `{ id, index, selected, warnings }[]`.

---

## 7. OpenRouter integration

- `GET /api/v1/models` → cached 24 h; show name, context length, prompt/completion price per 1M tokens, and whether it
  supports `response_format`. Favorites pinned on top.
- `POST /api/v1/chat/completions` with `stream: true`, headers `Authorization: Bearer <key>`,
  `X-Title: ClipForge` (optional attribution headers; no personal info).
- **No `json_schema` response_format for clips**: strict structured outputs need an object root, and the contract is a
  bare array. We rely on the prompt + parser + validation. (May revisit with a wrapper object later.)
- Messages: `system` = selected Bible prompt + clips JSON contract (contract appended by the app, not editable);
  `user` = video title/metadata + length bucket + full SRT transcript.
- Before sending: estimate tokens (chars / 3.5) and warn if > 90% of the model's context length.
- Store usage (`prompt_tokens`, `completion_tokens`, cost if returned) in `llm/runs/<runId>.json`.
- Multiple named API keys (like v3), one active. Keys never reach the renderer after saving (renderer only sees key names
  and last 4 chars).

---

## 8. Transcription

- `installWhisperCpp({ to: <userData>/whisper.cpp, version: <pinned, ≥ 1.7.4> })` on first use (needs Xcode Command Line
  Tools; Doctor checks `xcode-select -p`).
- Models: tiny (75 MB), base (142 MB), small (466 MB), medium (1.5 GB), large-v2 (2.9 GB), large-v3 (2.9 GB).
  `downloadWhisperModel({ model, folder })` with progress; delete = remove the `.bin` file.
- Flow: ffmpeg → 16 kHz mono 16-bit WAV → `transcribe({ tokenLevelTimestamps: true, onProgress, signal, language })` →
  `toCaptions()` → `words.json`; segments grouped into SRT lines (max ~7 s or sentence end) → `transcript.srt`/`.txt`.
- Logs: whisper stdout/stderr streamed to the logs drawer; progress bar from `onProgress`.
- Cancel uses the AbortController signal.
- Upload own SRT: parsed and validated; `words.json` is then **approximated** by spreading each line's words evenly
  across its time range (flagged in UI: "caption timing approximate").
- Remove cache: deletes transcript files for this project (not the model).

---

## 9. Clip Studio (Remotion)

**Cutting (smart cut, decided in Phase 4).** After clips.json is accepted, a CutJob stream-copies each selected clip
(`-c copy`) starting at the last keyframe before `start − padding`, with no re-encode, so it's fast and small. The exact clip
start is then applied in Remotion with `trimBefore = (clipStart − cutStart) × fps`. A VideoToolbox re-encode is used only
as a fallback when stream copy fails or the codec/container isn't playable in Chromium. The only full encode happens at export.

**Composition** `ClipComposition` props:
```ts
{ videoSrc: string; durationInFrames: number; fps: number; width: number; height: number;
  aspect: '16:9' | '9:16' | '1:1' | '4:5'; framing: 'crop-center' | 'fit-blur' | 'fit-black';
  words: Word[];              // already shifted so 0 = clip start
  caption: CaptionStyle;      // from a preset, with user overrides
  watermark: WatermarkConfig | null;
  trim: { startMs: number; endMs: number } }
```
- `<OffthreadVideo>` for the clip, `@remotion/captions` `createTikTokStyleCaptions()` to page words
  (`combineTokensWithinMilliseconds` from the preset), `<Sequence>` per page.
- **Caption presets** (data, not code — `src/remotion/presets/*.ts`): font family (Google Fonts), size, weight, text color,
  active-word color, stroke, shadow, background box, uppercase, position (top/middle/bottom + offset), max words/page,
  animation (`none | pop | karaoke | bounce | typewriter`). Ship 6: *Bold Pop*, *Karaoke Yellow*, *Clean Subtitle*,
  *Boxed*, *Minimal Lowercase*, *Hormozi-style*. User can tweak and save custom presets.
- **Watermark**: image (PNG/SVG) or text; position (9-grid), margin, scale, opacity; saved as reusable profiles.
- **Preview**: `<Player>` in the renderer with controls, scrubbing, loop; edits apply live.
- **Export**: RenderJob per clip (queue, concurrency 1), `renderMedia({ codec: 'h264', crf: 18 })` →
  `<output>/<project-slug>/<NN>-<slug>.mp4`; progress per clip; "Open in Finder" and "Export all selected".

---

## 10. Humanized captions (step 5)

Per selected clip, an LLM call (OpenRouter, model chosen separately from step 3) with: clip topic, viewerValue,
transcriptionPart, video title, target platforms, tone, hashtag count. Returns JSON:
`{ youtube: { title, description }, instagram: { caption, hashtags[] }, tiktok: { caption, hashtags[] },
   linkedin: { post }, x: { post } }` (only requested platforms).
"Humanized" rules baked into the system prompt: plain words, varied sentence length, no em dashes, no clichés
("In today's fast-paced world", "Unlock", "Dive in", "Game-changer"), no emoji spam, first line is a hook, sounds like a
creator not a brand. Editable results, copy buttons, regenerate per platform, saved to project + output folder.

---

## 11. UI shell

- Keep the v3 look: warm dark-gray background, rounded cards, indigo accent, pill-style step tabs across the top
  (now 5: **Source · Transcription · Clips JSON · Clip Studio · Captions**), floating bottom-right buttons for
  "open project folder" and theme.
- Step tabs show status (locked / done / running / error). A step unlocks when the previous one is done; done steps stay
  clickable.
- Header: project switcher (recent projects, new project). Global Settings dialog: workspace folder, output folder,
  OpenRouter keys, default models, upload mode, cut padding, Doctor.
- Logs drawer (terminal icon, like v3) shows the current job's live log.

---

## 12. Apple Silicon (M1) performance

The app is built for M-series Macs, M1 first. See also AGENTS.md → performance mandate.

| Area | Fast path on M1 | Fallback |
|---|---|---|
| Binaries | arm64 Node/Electron, Homebrew `/opt/homebrew` ffmpeg & yt-dlp | — (never Rosetta) |
| Whisper | whisper.cpp + **Metal**, flash attention, threads = 4 P-cores; optional Core ML encoder for the ANE | CPU only, with a warning |
| Audio extract | `ffmpeg -vn -ac 1 -ar 16000 -c:a pcm_s16le` (no video decode) | — |
| Cutting | `-hwaccel videotoolbox` decode + `h264_videotoolbox` encode | `libx264 -preset veryfast -crf 18` |
| Remotion render | `hardwareAcceleration: 'if-possible'`, `concurrency` ≈ 4 (measured), JPEG frames, cached bundle, pre-cut inputs | software x264 |
| Preview | Player plays the pre-cut clip (small file) over the local MediaServer | — |
| Memory | streams only; one heavy job at a time (8–16 GB unified memory) | queue |
| UI | virtualized transcript/clip lists, throttled job events | — |

Default model suggestion on M1: **small** or **medium** for speed/accuracy balance; large-v3 for best accuracy when time allows.

## 13. Error handling & safety

- All IPC payloads validated with zod in main. Paths from the renderer are resolved and must stay inside the workspace,
  userData or the chosen output folder.
- Child processes are spawned with argument arrays (no shell strings). YouTube URLs are validated before passing to yt-dlp.
- MediaServer binds to 127.0.0.1 only and requires the per-launch token.
- Every job failure shows a readable error + "Copy log" button.


---

## 14. Prototype build notes (v0.1.0)

- **Smart cut:** cuts are stream-copied from the last keyframe; Remotion trims with `trimBefore`. Only fallback/export
  re-encodes. Cut temp files use `.copy-*` / `.encode-*` and are renamed atomically.
- **Render worker:** `src/render-worker/index.mjs` is plain ESM so `utilityProcess.fork` can run it. Dev uses
  `src/render-worker/index.mjs`; packaged builds use `out/render-worker/index.mjs` inside the app bundle.
- **Bundle:** dev keeps a content-hash cache in `userData/remotion-bundle/<hash>`; `npm run dist:mac` builds
  `out/remotion-bundle` and ships it as an extra resource.
- **Browser:** dev downloads Chrome Headless Shell into `node_modules/.remotion`; packaged builds change the worker
  cwd to `userData/remotion-browser` (with a package.json) so `ensureBrowser()` installs under app data.
- **Compositor:** the packaged app ships `@remotion/compositor-darwin-arm64` in `Contents/Resources/compositor` and
  passes it as `binariesDirectory` so the executable is not read from inside `app.asar`.
- **Captions/watermarks:** font size and stroke/shadow/box scale from the **short side** of the output frame.
- **Export bitrate:** 8M for 1080×1920 / 1920×1080, 6M for 1080×1080 / 1080×1350, 5M for ≤720p; High quality is ×1.5.
- **Packaging:** electron-builder arm64 DMG + ZIP, ad-hoc signing, no notarization; prompts/bundle/scripts are extra
  resources, while the worker/scripts also live in the app bundle for module resolution.


---

## 15. Phase 9 refinement notes

- **Preview/export source:** Chromium-playable sources (h264/vp8/vp9/av1) are rendered directly from the original
  file with `trimBefore = trimStartMs`; stream-copied cuts are no longer used for preview or export. This removes the
  audio/video start-time offsets that `-c copy -avoid_negative_ts make_zero` can introduce. Non-playable codecs fall
  back to a cut that the cutter re-encodes from the exact clip start with VideoToolbox (libx264 fallback).
- **Caption timing:** Player and export share `wordsForTrim()` and the same page builder. A 75 s export measured
  ~15 ms waveform lag against the source; Tiny word-level transcription is noisier and is reported separately.
- **Watermarks:** the Player reads the live draft config, image imports are copied into `userData/watermarks`, and
  `exportStateHash` includes `watermarkEnabled`. Fonts are loaded before render via `delayRender` +
  `waitForCaptionFonts()`.
- **Captions:** `builtin-captions-v2` is plain text with `[SECTION]` markers. No JSON mode or JSON parsing; the parser
  tolerates fences, bold/lowercase markers, missing `[END]`, chatter and comma-separated hashtags. Raw output is saved
  as `captions/<clip>.captions.txt` alongside the structured `captions.json`.
- **Clips:** `maxClips` is gone from the UI/IPC/run files; v2 prompts let the model choose the count and `[]` is a
  valid result. v1 prompts still work and get `{{maxClips}} = 10` silently.
- **Type scale:** 12 px minimum, 13 px labels, 14 px body/inputs, 15–16 px section titles, 20 px step titles.
- **Export progress:** the worker reports rendered/encoded frames and stage through throttled job-progress detail; the
  renderer shows a docked queue, the header shows a progress bar, and the main process drives the dock progress bar and
  a completion notification.


### Output layout (post-Phase 9 follow-up)

```
~/ClipForge/output/<PROJECT_NAME>/
  exports.json
  <WATERMARK_PROFILE>/
    <NN-topic>/
      <NN-topic>.mp4
      <NN-topic>_caption.txt
```

The watermark folder is the saved profile name, or `No-watermark` / `Custom-watermark`. The caption file is written
both at export time (if a caption record exists) and whenever captions are saved after an export.
