CLIPFORGE_REPORT phase=0

## Summary

Phase 0 delivers the ClipForge v4 desktop foundation on the M1: an electron-vite + React 19 + strict
TypeScript app with the warm v3-style five-pill stepper, persisted projects, settings and safeStorage
secrets, a zod-validated typed IPC surface, a cancellable job manager with a live logs drawer, a
token-protected local media server with HTTP range support, a real machine Doctor, and unit/integration
tests for time, SRT, locking, media paths and stores. No upload, Whisper, OpenRouter or Remotion work was
started; placeholder folders for those phases are in place.

## Implemented (by feature ID)

- **F0.1 — Electron + React + TS shell.** electron-vite 6.0.0, React 19.3.1, TypeScript 5.9.3 strict,
  Tailwind CSS v4, vendored shadcn/Radix components, lucide icons, 1440×960 default window (min 1100×760),
  `hiddenInset` title bar, `#211f1e` background, dark/light warm themes. Node 22.23.5 arm64 and Electron
  45.6.1 arm64 both verified.
- **F0.2 — Five-step stepper.** Source · Transcription · Clips JSON · Clip Studio · Captions, pill tabs,
  active accent ring, locked/ready/running/done/error states. Locking is persisted and enforced in the
  main process; setting an earlier step back re-locks every later step. Each step shows a "Coming in
  Phase N" card; the dev-only toolbar can mark done / running / error / reset.
- **F0.3 — Projects.** `project.json` per ARCHITECTURE §5; create, recent list, open, rename, delete to
  macOS Trash via `shell.trashItem`; newest-first list; resume last project at its furthest unlocked
  step; empty state with New project and recent projects.
- **F0.4 — Settings.** Atomic `settings.json` with `schemaVersion: 1`, editable workspace/output folders
  plus native folder picker, upload mode copy/reference, cut padding, dark/light theme; all persisted.
  A partial-patch zod bug that injected defaults (clearing `lastProjectId`) was found during manual
  testing and fixed; a regression test covers it.
- **F0.5 — Doctor.** Real main-process checks for ffmpeg, ffprobe, yt-dlp (managed or Homebrew/PATH),
  `xcode-select -p`, `<userData>/whisper.cpp`, and free disk space on the workspace volume, with copyable
  fix commands. Final result on this Mac: ffmpeg 8.1.1, ffprobe 8.1.1, yt-dlp 2026.11.23, Xcode CLT
  present, whisper.cpp not installed (expected), disk 1.7 GB free (warning).
- **F0.6 — JobManager.** `start(type, runner)`, progress (throttled ≤10/s), 2,000-line ring buffer per
  job, log/status/progress events over `job:event`, cancel via AbortController, failure state and error
  line, dev `demo.sleep` (10 s, 20 log lines, cancellable), logs drawer with stick-to-bottom, Copy log,
  clear/failed display. Actual clipboard copy verified with `pbpaste`.
- **F0.7 — Floating buttons + theme.** Bottom-right Finder (opens the project folder) and theme toggle
  buttons; theme is persisted in settings and applies instantly. Both verified.

Supporting F0 work: typed IPC contract with per-channel zod input/output schemas and a single main router;
preload `window.api`; Streamable secrets store with safeStorage; MediaServer path guard/range parsing;
`time.ts`, `srt.ts`, fixtures and 89 tests.

## Not done / partially done

- **Native folder-picker selection was not completed end-to-end.** Clicking Choose opens the native macOS
  folder dialog, but this unattended session could not drive it: Screen Recording and System Events
  keystrokes are denied by macOS TCC. The path inputs are also editable, and editing the output folder in
  the Settings dialog created the folder and persisted it (then restored). The picker wiring itself is
  straightforward `dialog.showOpenDialog`.
- **The configured 1440×960 window is clamped by this Mac's 1440×900 display.** The BrowserWindow is
  created at 1440×960, min 1100×760, but the actual renderer viewport was 1440×810. Code and screenshot
  verify the configuration; macOS constrained the outer window.
- **Node 22 is not the shell default.** Homebrew's linked `node` is v26.13.1; all Phase 0 commands were run
  with `/opt/homebrew/opt/node@22/bin` first on PATH (v22.23.5). This should be pinned for Ashesh in a
  later small change (`.nvmrc` / `engines`) if desired.
- No future-phase features were built.

## Commits

| Hash (short) | Message |
|---|---|
| `0df7311` | feat: Phase 0 foundations — shell, IPC, projects, jobs, media server, doctor (F0.1–F0.7) |

Tag: `phase-0-done` → `0df73117c109ac09e986cb694780ff1b783ff1bc375db28c56f0269ea72caab6`

The implementation landed as one foundation commit because the scaffold, IPC contract, stores, renderer
and tests are interdependent; the docs/report/state change is the follow-up commit.

## Files changed (key ones)

- `src/shared/ipc-contract.ts` — single channel map with zod input/output schemas; `ipc-channels.ts` keeps
  main/preload names in sync; `ipc-api.ts` is the typed `window.api` surface.
- `src/main/ipc/index.ts` — router registering `ipcMain.handle` for every invoke channel, validating input
  and output, returning `{ok,data}` / `{ok,error}`.
- `src/preload/index.ts` — `contextBridge.exposeInMainWorld('api', …)`, sandbox-compatible, unsubscribe
  function for job events.
- `src/main/paths.ts` — userData (`~/Library/Application Support/ClipForge`), projects and output paths.
- `src/main/stores/settings-store.ts`, `secret-store.ts`, `project-store.ts`, `json-file.ts` — atomic JSON,
  injected encryptor/trash for tests, step locking.
- `src/main/jobs/job-manager.ts`, `demo-job.ts` — ring buffer, throttled events, abortable demo.
- `src/main/media-server.ts`, `media/path-guard.ts` — token, realpath guard, byte ranges, MIME types.
- `src/main/doctor.ts` — concurrent tool/CLT/whisper/disk checks with fix commands.
- `src/renderer/src/App.tsx` plus `components/*`, `stores/app-store.ts`, `styles/globals.css` — shell,
  tabs, placeholder panels, header/project switcher, settings, Doctor, logs drawer, empty state, toasts.
- `src/shared/time.ts`, `srt.ts`, `project-steps.ts`; `tests/*.test.ts`; `tests/fixtures/sample*.srt`.
- `README.md`, `docs/TODO.md`, `docs/FEATURES.md`.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **89 passed / 0 failed in 446 ms
  (9 files)** · `npm run build` pass.
- **Build output:** main 49.33 kB in 104 ms; preload 3.26 kB in 9 ms; renderer 2,329 modules, CSS 72.48 kB,
  JS 1,283.36 kB in 1.58 s.
- **App launch:** `npm run dev` opens the app with no console errors or warnings (CSP without `unsafe-eval`);
  `npm run start` loads the production `file://` build, no console messages, dev-only tools hidden.
- **Sandbox:** renderer `typeof require` and `typeof process` are `undefined`; `window.api` exposes only the
  typed namespaces app/settings/projects/secrets/doctor/jobs/media/system.
- **Project flow:** created "Phase 0 verification"; it appeared in the switcher; source marked done unlocked
  Transcription; quit + relaunch restored the same project and the furthest unlocked step. Reset source
  re-locked all later steps. Rename persisted to `project.json`. Deleting a throwaway project removed its
  folder from `~/ClipForge/projects` and a Finder Trash listing confirmed the folder id in Trash.
- **Settings:** upload mode reference, padding 2 s, and light theme persisted to `settings.json` and survived
  relaunch (then reset to copy/0/dark). Editing the output folder created `~/ClipForge/output-verify` and
  saved it (then restored). The native picker opened but could not be driven (see Not done).
- **Doctor (real machine):** final run — ffmpeg 8.1.1 at `/opt/homebrew/bin/ffmpeg`; ffprobe 8.1.1;
  yt-dlp 2026.11.23 at `/opt/homebrew/bin/yt-dlp`; Xcode CLT `/Library/Developer/CommandLineTools`;
  whisper.cpp warning "not installed yet"; disk **1.7 GB free of 228.3 GB** (warning under 10 GB).
  Earlier in the run yt-dlp was missing and Doctor correctly showed `brew install yt-dlp`; the Homebrew
  link appeared at 01:18 without the agent installing it.
- **Jobs:** demo ran 20 log lines at 500 ms, progress reached 15% at ~3 s, Cancel changed status to
  cancelled and stopped further lines; a completed run reached 100% and "Demo job finished cleanly."
  Copy log produced the expected timestamped terminal text on the clipboard (checked with `pbpaste`).
- **MediaServer:** random port and token per launch (observed different ports on each restart). Using a
  7,264-byte local MP4: `curl` full request → **200**, `Content-Type: video/mp4`, `Content-Length: 7264`;
  `curl -r 0-99` → **206**, `Content-Range: bytes 0-99/7264`, 100 bytes; `/etc/hosts` URL → **403**;
  wrong token → **404**; missing file → **404**.
- **Secrets:** actual safeStorage add/list/remove on the M1 returned `last4: "1234"`, wrote a 54-byte
  encrypted `secrets.bin`, and `grep` found zero plaintext occurrences of the value. Unit tests inject a fake
  encryptor for the non-Electron logic.
- **IPC validation:** empty project name rejected by zod (`INVALID_INPUT` message), `../../etc` project id
  rejected with "Invalid project id". Note: the envelope code is preserved in main but the preload unwraps
  to an Error, and `error.code` does not survive contextBridge; the message does.
- **M1 performance:** no heavy video operations in Phase 0. Build/test/startup timings are above; UI stays
  responsive while logs stream. No Metal/VideoToolbox paths are exercised yet.

## Known issues / risks

- **Disk is critically low:** `df` shows 1.7 GiB free (100% used). Doctor flags it. Later phases (models,
  ffmpeg cuts, renders) will need cleanup; no user files were removed by this run.
- **yt-dlp** was missing at the first Doctor run. It appeared at 01:18 (Homebrew) during the session; we did
  not install it. If it disappears, Doctor shows the exact fix.
- **whisper.cpp** is not installed, which is expected in Phase 0 and shown as a warning, not a failure.
- **Folder picker selection** is the one acceptance item not driven end-to-end (macOS automation permission
  denied). Native dialog opening is confirmed manually; path edit + persistence is tested.
- **Window height:** configured 960, actual content 810 on the 1440×900 M1 Air display.
- **Node version:** default shell Node 26.13.1; Phase 0 was verified with Homebrew node@22 (22.23.5). Add a
  pin before asking Ashesh to run the loop from a fresh terminal.
- **One foundation commit** rather than many small ones; the dependency chain made intermediate green commits
  impractical in this first scaffold. Future phases will split per feature.
- Remote debugging is enabled on 127.0.0.1:9223 only when `!app.isPackaged` (used for automated UI checks).
- Job history is in memory for the app session only; not persisted (not required by Phase 0).
- No packaging/signing; that remains Phase 7.

## Decisions made (not in the docs)

- Used Homebrew `node@22` 22.23.5 (arm64) for every npm command because the default linked Node is 26.
- Chose Vite 7.3.8 + `@vitejs/plugin-react` 5.2.0 (electron-vite 6 supports Vite 6–8; plugin 6 would add
  oxc peer complexity) and TypeScript 5.9.3 instead of TypeScript 7 for typescript-eslint compatibility.
- Tailwind v4 CSS-first setup; shadcn/Radix components vendored by hand (no interactive CLI), Sonner for
  toasts; warm dark palette with indigo accent and `.light` class tokens.
- Settings paths are editable as well as pickable, so they can be corrected without a dialog.
- Preload unwraps the `{ok,data}` envelope and throws an Error for ergonomic renderer calls; error codes are
  present in main responses but not preserved as properties across contextBridge.
- Clipboard writes go through a tiny main IPC channel instead of `navigator.clipboard`, which is unreliable
  under `file://`; this powers Copy log and Copy fix command.
- MediaServer additionally enforces `realpath` containment (symlink safety), CORS headers, HEAD and 416.
- The job drawer owns its stick-to-bottom state locally; job logs are capped at 2,000 lines on both sides.
- Doctor's ffprobe fix command uses `brew install ffmpeg` (ffprobe ships with ffmpeg).
- `AGENTS.md` arrived with formatting-only changes in the working tree; they were committed as-is.

## Questions for Claude

- Is the single Phase 0 foundation commit acceptable given the interdependent scaffold? Future phases will
  use smaller per-feature commits.
- Should Phase 1 add a Node 22 pin (`.nvmrc` + `engines`) and a preflight that refuses the wrong Node, or is
  the README instruction enough?
- Do you want the folder picker selection covered by an integration test with an injected dialog, given that
  macOS TCC blocks UI automation on this machine?

## Dependency versions added

| Package | Version |
|---|---|
| Electron | 45.6.1 (arm64) |
| electron-vite | 6.0.0 |
| Node (host) | 22.23.5 arm64 |
| Node (Electron embedded) | 24.23.0 arm64 |
| Chromium | 156.0.8078.129 |
| React / React DOM | 19.3.1 |
| Vite | 7.3.8 |
| @vitejs/plugin-react | 5.2.0 |
| TypeScript | 5.9.3 |
| Tailwind CSS / @tailwindcss/vite | 4.3.5 |
| zod | 4.6.7 |
| zustand | 5.1.0 |
| nanoid | 5.1.16 |
| vitest | 5.1.2 |
| ESLint | 10.16.0 |
| typescript-eslint | 8.74.0 |
| eslint-plugin-react-hooks | 7.1.1 |
| prettier | 3.10.2 |
| lucide-react | 1.87.0 |
| sonner | 2.0.8 |
| Radix UI | dialog 1.3.1, dropdown-menu 2.2.1, progress 1.2.1, scroll-area 1.4.0, select 2.4.1, slot 1.5.0, tabs 1.2.1, tooltip 1.4.1 |
| Homebrew ffmpeg/ffprobe | 8.1.1 |
| Homebrew yt-dlp | 2026.11.23 |
