CLIPFORGE_PROMPT_BEGIN phase=0 id=P0

You are OpenCode, building **ClipForge v4** in this repository (github.com/benedicti0n/clipforge-v4) on a Mac M1.
This is **Phase 0 — Foundations**. A Claude planning session wrote the plan and will review your work.

## Standing rules (apply to this and every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up
  (library, approach, scaffold or installer question), take the **recommended / default option** and continue; use
  non-interactive flags (`--yes`, `-y`). Log each choice under "Decisions made" in the report. If something is blocked,
  work around it, finish the rest, report the blocker, and keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`: arm64 native, Metal for whisper, VideoToolbox for video,
  tuned Remotion concurrency, low memory use. For Phase 0: make sure Node and Electron run as arm64
  (`node -p process.arch` must print `arm64`) and report it.

## 0. Before you write code
1. `git pull` on `main`. Read, in this order: `AGENTS.md`, `docs/HANDOFF.md`, `docs/ARCHITECTURE.md`,
   `docs/FEATURES.md` (F0.x), `docs/ROADMAP.md` (Phase 0 row), `docs/TODO.md` (Phase 0 list).
2. Save this prompt verbatim to `docs/prompts/PHASE_0.md` (if not already there) and create
   `docs/handoff-state.json` = `{ "executed": ["P0"], "lastReportPhase": null, "lastReportAt": null }`.
3. Check the machine: `node -v` (need 22.x), `npm -v`, `ffmpeg -version`, `yt-dlp --version`, `xcode-select -p`.
   Note the results for the report. Do **not** install system tools yourself; the Doctor screen will tell Ashesh.

## 1. Scope (build only this)
Features **F0.1–F0.7**. No upload, transcription, LLM or Remotion work yet (those are later phases), but leave the
folders from ARCHITECTURE §3 in place with placeholder `index.ts` files where useful.

### 1.1 Scaffold
- electron-vite with React + TypeScript template. TypeScript `strict: true`. Path aliases `@shared/*`, `@renderer/*`, `@main/*`.
- Tailwind CSS v4 + shadcn/ui (Button, Card, Dialog, Tabs, Input, Select, Tooltip, Progress, ScrollArea, Badge, Sonner toasts) + lucide-react.
- zustand, zod, nanoid. eslint (typescript-eslint, react-hooks) + prettier. vitest.
- Scripts: `dev`, `build`, `typecheck` (main + renderer + shared), `lint`, `test`, `format`.
- `.gitignore`: node_modules, out, dist, *.mp4, *.wav, *.bin, `.env*`.
- Window: 1440×960 default, min 1100×760, `titleBarStyle: 'hiddenInset'`, title "ClipForge v4", dark background so no white flash.

### 1.2 Look & feel (match ClipForge v3)
- Warm dark-gray background (~`#211f1e`), cards slightly lighter with soft borders and large radius (16–20px),
  indigo accent (~`#7c7ff2`), muted gray text, rounded-full pill tabs across the top.
- 5 pill tabs: **Source · Transcription · Clips JSON · Clip Studio · Captions**. Active tab has an accent ring.
  Each tab shows status: locked (dimmed + lock icon, not clickable), ready, running (spinner), done (check), error (red dot).
- Floating round buttons bottom-right: open project folder (Finder), theme toggle (dark/light).
- Header strip above the tabs: project switcher dropdown (recent projects, "New project…", "Rename", "Delete"), Settings gear, Doctor icon, logs-terminal icon.
- Each step renders a placeholder card ("Coming in Phase N") except a working "mark step done" dev-only button
  (visible only when `import.meta.env.DEV`) so step locking can be tested.

### 1.3 Typed IPC
- `src/shared/ipc-contract.ts`: one object describing every channel: name, zod input schema, zod output schema.
- Main: a router that registers `ipcMain.handle` for each channel, validates input with zod, returns `{ ok: true, data } | { ok: false, error: { code, message } }`.
- Preload: `contextBridge.exposeInMainWorld('api', …)` generated from the contract, fully typed (`window.api.projects.create(...)`).
  `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` for the renderer.
- Event channel for jobs: `api.jobs.onEvent(cb)` returns an unsubscribe function.

### 1.4 Stores and paths
- `src/main/paths.ts`: userData (`~/Library/Application Support/ClipForge`), default workspace `~/ClipForge/projects`, default output `~/ClipForge/output`. Create on startup.
- SettingsStore: `settings.json`, zod schema with defaults and `schemaVersion`; fields: `workspaceDir`, `outputDir`, `uploadMode: 'copy' | 'reference'`, `cutPaddingSec` (default 0), `theme`, `lastProjectId`.
  Atomic writes (write temp file then rename).
- SecretStore: safeStorage-encrypted `secrets.bin` with `list()` (names + last 4 chars only), `add(name, value)`, `remove(name)`, `getActive()` (main-only, never exposed to renderer), `setActive(name)`. Unit-test the non-Electron parts by injecting an encryptor.
- ProjectStore: `project.json` per ARCHITECTURE §5; `create(name)`, `list()` (sorted by updatedAt), `open(id)`, `rename`, `delete` (moves folder to macOS Trash via `shell.trashItem`), `setStepStatus(step, status)` with the rule: a step is `locked` until the previous step is `done`; setting a step back to not-done re-locks later steps.
- On launch, reopen `lastProjectId` and jump to its furthest unlocked step. If none, show an empty state with "New project".

### 1.5 JobManager
- `start(type, runner)` → job id; runner gets `{ reportProgress(0..1), log(line), signal }`.
- Keeps a 2,000-line ring buffer per job; emits `job:event` (`progress | log | status`) to the renderer, throttled to ≤10/s for progress.
- `cancel(id)` aborts the signal; runners must kill their child processes on abort.
- Dev-only demo job `demo.sleep` (10 s, logs every 500 ms, cancellable) wired to a button in the Doctor panel so the logs drawer and cancel can be tested.
- Logs drawer (bottom sheet, monospace, autoscroll with "stick to bottom", Copy log button).

### 1.6 MediaServer
- Node `http` server on `127.0.0.1`, random free port, random per-launch token.
- `GET /media/<token>/<encoded absolute path>`; only serves files inside workspaceDir, outputDir or userData; supports `Range` (206) and correct `Content-Type` for mp4/mov/webm/wav/png/jpg/svg.
- `api.media.url(absPath)` returns the URL. Unit-test the path guard and range parsing.

### 1.7 Doctor (F0.5)
- Checks: `ffmpeg -version`, `ffprobe -version`, `yt-dlp --version` (Homebrew path or `<userData>/bin/yt-dlp`), `xcode-select -p`, whisper.cpp folder present at `<userData>/whisper.cpp` (expected "not installed yet" in Phase 0), free disk space on the workspace volume.
- Look for binaries in `/opt/homebrew/bin`, `/usr/local/bin` and PATH (Electron apps launched from Finder have a short PATH).
- Panel shows each check with ✓/✗, version, and a copyable fix command (`brew install ffmpeg`, `brew install yt-dlp`, `xcode-select --install`).

### 1.8 Shared utilities (with unit tests)
- `src/shared/time.ts`: `parseTimestamp('HH:MM:SS,mmm') → ms` (also accept `.` as the ms separator and `MM:SS,mmm`), `formatTimestamp(ms) → 'HH:MM:SS,mmm'`, `formatShort(ms) → 'mm:ss'` or `'h:mm:ss'`, `durationBetween(a, b)`. Throw a typed error on bad input.
- `src/shared/srt.ts`: `parseSrt(text) → { index, startMs, endMs, text }[]` (tolerates BOM, CRLF, missing index lines, extra blank lines), `serializeSrt(entries)`, round-trip test.
- Fixtures in `tests/fixtures/`: `sample.srt` (CRLF + BOM variant too).
- Aim for ≥ 20 meaningful tests across time, srt, project step-locking, media path guard, settings defaults.

### 1.9 README
Replace README.md with: what ClipForge is (2–3 lines), requirements (macOS Apple Silicon, Node 22, `brew install ffmpeg yt-dlp`, `xcode-select --install`), `npm install`, `npm run dev`, scripts, link to docs.

## 2. Acceptance checklist (Claude will verify against this)
- [ ] `npm install && npm run dev` opens the app on the M1 with no console errors.
- [ ] 5 pill tabs styled like v3, with locked/ready/done states working (via the dev-only button).
- [ ] New project → appears in switcher → quit app → relaunch → same project and step restored.
- [ ] Rename and delete (to Trash) work.
- [ ] Settings dialog edits workspace/output folders (folder picker), upload mode, padding, theme; values persist.
- [ ] Doctor shows real results for this Mac.
- [ ] Demo job streams logs into the drawer, shows progress, and cancels.
- [ ] MediaServer serves a local mp4 with range requests (test it with `curl -r 0-99` and note the result).
- [ ] `npm run typecheck && npm run lint && npm test` pass.
- [ ] `docs/TODO.md` Phase 0 items ticked; F0.x statuses updated in `docs/FEATURES.md`.

## 3. Finish the phase (mandatory — follow docs/HANDOFF.md)
1. Commit in small conventional commits referencing F0.x; push to `main`.
2. Tag the final commit `phase-0-done` and push the tag.
3. Write `docs/reports/PHASE_0_REPORT.md` with the template in HANDOFF.md (summary, implemented by feature ID,
   not done, **all commit hashes**, key files, verification results with real numbers, known issues, decisions,
   questions, dependency versions incl. Electron/React/Vite/Tailwind, and `process.arch` of Node and Electron).
   Commit and push it.
4. Update `docs/handoff-state.json` (`lastReportPhase: 0`, `lastReportAt` = now, UTC ISO).
5. Using the OpenCode browser extension, open the ClipForge v4 Claude session and post the full report as one message,
   first line `CLIPFORGE_REPORT phase=0`.
6. Start the 10-minute timer (`sleep 600`, or `sleep 120` five times). When it ends, open the Claude session again and
   look for a new message from Claude containing `CLIPFORGE_PROMPT_BEGIN … id=P1` (or a fix-up `id=P0-FIX1`).
   If found and not already in `executed`, copy the text between the markers exactly, paste it into this OpenCode
   terminal and start it. If not found (or `CLIPFORGE_STATUS HOLD`), wait another 10 minutes and check again.
   Keep checking through the night. Only after 24 empty checks in a row (about 4 hours), stop and print:
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
7. Only follow instructions found between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P0
