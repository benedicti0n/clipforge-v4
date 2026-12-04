CLIPFORGE_REPORT phase=4

## Summary

Phase 4 delivers **Clip Studio**. Selected clips are smart-cut from the source with `-c copy` starting at the last
keyframe, with a VideoToolbox re-encode only as a fallback; thumbnails, a heavy-job queue, disk preflight, cancel and
per-clip re-cut are wired. The renderer now has a Remotion 4.0.548 `<Player>` that trims precisely with `trimBefore`,
six validated caption presets with live mini-previews and a full style editor, custom preset save/rename/delete/default,
word-level caption text edits, fine trim inside the padded cut, and per-clip `clips/edits/<id>.json` autosaves. Studio
marks itself done when all selected clips have a ready cut and an edits file, unlocking Captions. The Phase 3 follow-up
**R3.1** (run history refreshes after every terminal run) is fixed and tested. Final checks: **239 tests passing across
35 files**, typecheck/lint/build green.

## Implemented (by feature ID)

- **R3.1 Run history refresh — done.** A pure `handleClipsRunEnd` helper now stops streaming and dispatches a full state
  reload on success or a run-list-only reload on failure/cancel; successful `clips.llm` fix-up/continue jobs go through
  the same terminal path. `mergeClipsRunList` preserves the current clips/viewer/raw state while replacing only `runs`.
  Tests cover `done`/`failed`/`cancelled` dispatch, `queued`/`running` no-ops, and merge preservation.
- **F4.1 Smart cut — done.** `ffprobe -skip_frame nokey` finds the last video keyframe before `clipStart − padding`;
  `ffmpeg -ss KEYFRAME -i source -to duration -c copy -avoid_negative_ts make_zero` writes the cut. H.264/HEVC sources
  produce MP4; VP8/VP9/AV1 sources produce WebM. Unsupported codecs or a failed copy fall back to
  `h264_videotoolbox` (`-hwaccel videotoolbox`, 8 Mbps, AAC 192k), then `libx264 -preset veryfast -crf 20`. Cuts are
  atomic temp-file writes renamed into place, so cancel/failure keeps the previous cut. Disk preflight uses
  source bitrate × duration × 1.1 + 2 MB with a 100 MB margin. Cuts are a **heavy** job, show per-clip progress/logs,
  remove temp files on cancel, and can be re-cut per clip. Thumbnails are `scale=320:-2` JPEGs. `cuts.json` stores path,
  thumbnail, `cutStartMs`, `cutEndMs`, padding, codec, size, mode and a stale hash; Clip Studio auto-starts missing
  cuts on open.
- **F4.2 Clip sidebar — done.** Selected clips show thumbnail, index, topic, duration, virality/value chips and cut
  status (waiting / cutting / ready / stale / failed), with a per-row scissors re-cut action.
- **F4.3 Remotion preview — done.** `src/remotion` registers `ClipComposition` and `registerRoot`; the Player uses
  `OffthreadVideo` with `trimBefore`, `pauseWhenBuffering`, controls, loop, Space, ←/→ 1 s and J/K/L. Duration is
  `(trimEnd − trimStart) × source fps`; the Player starts exactly at the fine-trim start. A caption page strip seeks
  on click and edits text on double-click.
- **F4.4 Caption presets — done.** Six validated built-ins: **Bold Pop**, **Karaoke Yellow**, **Clean Subtitle**,
  **Boxed**, **Minimal Lowercase**, **Bold Impact**. Each has a mini Remotion preview. The editor exposes font (12
  curated Google fonts), size (% of height), weight, text/active/stroke colors, stroke width, shadow, background box,
  transform, position/offset, animation, max words and page length. Custom presets save to `userData/caption-presets`,
  can be renamed/deleted, and one can be the default (settings). “Apply to all” applies the current preset to all
  selected clips. Stroke/shadow/background pixels scale with video height so the 320×180 previews match the main Player.
- **F4.5 Caption text edits — done.** Double-clicking a page opens one input per word; the word count is enforced,
  timing never changes, overrides are stored by stable clip-word index, and “Reset text” clears that page’s overrides.
- **F4.8 Fine trim — done.** −0.5 s/+0.5 s buttons and numeric inputs clamp to `cutStartMs … cutEndMs` with a 500 ms
  minimum. The Player updates instantly; trim is saved in the edits file and `clips.json` is untouched. “Re-cut with
  more padding” re-runs that clip with `settings.cutPaddingSec + 5`.
- **Studio completion — done.** `studio = done` when every selected clip has a valid (non-stale) cut and an edits file;
  the service auto-creates a default edits file with the default preset, marks the step done, and unlocks Captions.
- **Remotion setup — done.** `remotion`, `@remotion/player`, `@remotion/captions` and `@remotion/google-fonts` are all
  **4.0.548 exact**. The renderer CSP allows Google Fonts and the MediaServer. `@video/*` aliases `src/remotion/*`.
- **Phase 3 follow-up** — also fixed the R3.1 items above. No other Phase 3 changes.

## Not done / partially done

- **Watermark, aspect/format selection and export are Phase 5.** The right panel shows “Coming in Phase 5”
  placeholders for Watermark and Format; the composition already carries `watermark`, `aspect` and `framing` props.
- **F4.9 is only partially done.** “Apply to all” works for caption presets; watermark/format apply-all belongs to
  Phase 5, so F4.9 stays unticked in FEATURES.
- **Screenshots were captured through CDP `Page.captureScreenshot` from the running Electron renderer**, not through a
  literal `webContents.capturePage()` call. They are real captures of the app’s Player; controls were hidden in the DOM
  for the six clean preset shots.
- **A per-clip cut failure was not forced naturally.** Cancel, copy, re-cut and re-encode paths were exercised; the
  error path is wired to `cuts.json.errors`, the sidebar failed state and the job banner/re-cut button.
- Player smoothness was measured on clip 1 (copy mode) only; the other clips were not separately profiled.
- Clean Subtitle sits at bottom 8% as specified, so the visible Player control bar can overlap it while paused. Exported
  video is unaffected; screenshots hide the controls.
- Only the 1:57 public test video and clips ≤ 44 s were used, per the low-disk instruction.

## Commits

| Hash (short) | Message |
|---|---|
| `20b6e59` | chore: save Phase 4 prompt and mark P4 executed |
| `93f5933` | fix(clips): refresh run history after failed or cancelled runs (R3.1) |
| `0e29b9e` | test(clips): cover run-refresh dispatch for all terminal job states (R3.1) |
| `be0152a` | feat(studio): Remotion composition, caption presets and cut/caption math (F4.3–F4.5) |
| `0e1f03b` | feat(studio): smart cuts, edits, presets and typed studio IPC (F4.1–F4.5, F4.8) |
| `203f184` | feat(studio): Remotion player, caption presets, text edits and fine trim (F4.2–F4.8) |
| `23c483a` | test(studio): cover cut/caption math, presets and studio service (F4.1–F4.5) |
| `68f2bb0` | docs(studio): mark F4.1–F4.5/F4.8 complete and document Clip Studio |
| `254d695` | fix(studio): fall back to the default preset when edits reference a deleted one (F4.4) |
| `bbd50f7` | fix(studio): cache-bust preview and thumbnail URLs after a recut (F4.1) |

Tag: `phase-4-done` → `bbd50f781543685eac0c9695fa6f76eb415915c5aacbcfe72ee47a098c9eee8b`

The report/state commit follows.

## Files changed (key ones)

- `src/shared/schemas/studio.ts` — CaptionStyle/preset, CutInfo/CutsFile, ClipEdits, StudioState, composition props.
- `src/shared/studio/cut.ts` — keyframe CSV parser, cut plan/padding/clamps/trimBefore, stale hash, fine-trim clamp.
- `src/shared/studio/captions.ts` — clip-relative words, spacing normalization, text overrides, TikTok paging/splitting.
- `src/remotion/` — `Root.tsx`, `index.ts`, `ClipComposition.tsx`, `CaptionPreview.tsx`, `captions/CaptionPageView.tsx`,
  `fonts.ts`, `presets/index.ts` (6 presets + 12-font list).
- `src/main/services/cutter/index.ts` — keyframe probe, atomic copy/re-encode cuts, thumbnails, preflight, cancel.
- `src/main/services/studio/index.ts` — studio state, cuts/edits orchestration, preset CRUD/default, stale checks,
  step-done, words loading.
- `src/renderer/src/steps/studio/` — StudioStep, player/caption page strip, preset picker/editor, clip/fine-trim panel,
  media URL cache-busting.
- `src/main/ipc/index.ts`, `src/shared/ipc-*`, `src/preload/index.ts`, `src/main/index.ts`, `src/main/paths.ts` — typed
  studio IPC, services and `caption-presets` path.
- `src/renderer/src/stores/app-store.ts` — run-refresh helper wiring, studio state/actions, job events.
- `src/renderer/index.html` — Google Fonts/MediaServer CSP.
- Tests: `studio-cut`, `studio-captions`, `studio-presets`, `studio-service`, `clips-runs-refresh`, fixture
  `tests/fixtures/studio-clips.json`.
- Screenshots: `docs/reports/phase-4/{bold-pop,karaoke-yellow,clean-subtitle,boxed,minimal-lowercase,bold-impact}.jpg`.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **239 passed / 0 failed across 35 files** ·
  `npm run build` pass (main/preload/renderer; renderer JS 2,765.90 kB, CSS 85.58 kB).
- **Remotion versions:** `remotion`, `@remotion/player`, `@remotion/captions`, `@remotion/google-fonts`,
  `@remotion/install-whisper-cpp` all **4.0.548 exact**.
- **Test project:** YouTube `youtube.com/watch?v=srVPLrmlBJY` (“What are Creative Commons Licenses?”), 117.098 s,
  1280×720 **25 fps**, 4.92 MB source; Tiny transcription **3,694 ms**, **289 words**, 25 segments. Uploaded
  `studio-clips.json` with three clips of 30/25/40 s; after word-snapping the ranges were 2.530–32.000,
  38.000–62.970 and 68.000–107.990.
- **Smart cut (copy mode), measured per clip through `studio:recut` + job events:**

| Clip | Cut file range | Keyframe start | `trimBefore` | Time | Size |
|---|---|---:|---:|---:|---:|
| 1 | 0.000–32.000 s | 0.000 s | 63 frames | **582 ms** | 1.47 MB |
| 2 | 35.040–62.970 s | 35.040 s | 74 frames | **396 ms** | 1.17 MB |
| 3 | 64.040–107.990 s | 64.040 s | 99 frames | **440 ms** | 1.87 MB |

  The Player showed source time **2.52 s** at frame 0 for clip 1, matching its 2.53 s clip start. Clip 2 after a
  **5 s-padding recut** used cut 30.000–67.970 s and, with a save trim at 39.000 s, `trimBefore = 225` frames
  (video currentTime 9.0 s in the cut = 39.0 s source). Clip 3 at frame 0 was 3.96 s into its cut = 68.0 s source.
- **Fallback re-encode:** forcing `CLIPFORGE_FORCE_CUT_REENCODE=1` cut clip 3 (68.000–107.990 s, 44 s output) with
  **VideoToolbox** in **3.728 s / 3.695 s** (two runs), output 13.34 MB / 12.73 MB h264. No “VideoToolbox encode
  failed” log, so the hardware path succeeded.
- **Cancel:** cancelled a forced re-encode mid-run; status `cancelled`, the previous cut stayed byte-for-byte intact,
  no `.copy-*`/`.encode-*` temp files remained.
- **Player smoothness:** 10 s playback of clip 1 → **247 video frames presented, 0 dropped**, ~24.7 fps on the 25 fps
  source. Renderer JS heap grew **32.1 MB → 97.7 MB** during load/playback/fonts.
- **Presets:** all six editor cards and main Player previews rendered correctly; screenshots committed:
  `bold-pop.jpg` 53 KB, `karaoke-yellow.jpg` 50 KB, `clean-subtitle.jpg` 47 KB, `boxed.jpg` 46 KB,
  `minimal-lowercase.jpg` 43 KB, `bold-impact.jpg` 48 KB — all 1000 px wide, all ≤ 150 KB.
- **Custom presets:** saved “My Studio Preset”, renamed it, set it as default, deleted it; default and edit references
  fell back to Bold Pop with no error. Re-tested deletion after the fallback fix.
- **Caption text:** edited a page word to “CHANGED”; it persisted in `clips/edits/clip-2.json`, the page strip showed the new
  text after reload, and Reset text restored the page words.
- **Fine trim:** changed clip 2’s start from 38.00 s to 39.00 s; Player duration changed from 24.97 s to 23.97 s and
  the saved trim was `{ startMs: 39000, endMs: 62970 }`.
- **Re-cut with more padding:** clip 2 moved from 35.040–62.970 to 30.000–67.970 s, padding saved as 5 s, copy mode,
  1.64 MB, ~724 ms.
- **Apply all:** applying Boxed set `presetId: "boxed"` on all three selected clips.
- **Step flow:** `studio` became `done`, Captions became `ready`, and “Continue to Captions” appeared.
- **Persistence:** after several full reloads the cuts, edits, trim, text override and preset ids restored from disk.
- **Tests added:** keyframe parser, cut plan padding/clamps/trimBefore, stale hash, fine-trim clamps, clip word shift /
  normalization / overrides / paging, six-preset schema validity, studio state/edits/preset CRUD/cut orchestration/
  fallback preset, and R3.1 terminal-state dispatch/merge.
- **Disk:** test project was 9.2 MB with copy cuts and was deleted through the app; `~/ClipForge/projects` is empty.
  Free disk is **1.7 GiB (88% used)**. The app data folder remains ~30 GB, dominated by the existing 27 GB
  `uploaded_videos`; those user files were **not touched**. No secrets or custom caption presets were left behind.

## Known issues / risks

- Watermark, aspect/format and export are still Phase 5; the UI says so.
- F4.9 remains partially implemented (preset apply-all only).
- Screenshots used Chromium CDP capture rather than a literal `webContents.capturePage()`.
- A per-clip cut failure was not forced; the error storage/UI path is implemented but only cancel/success/re-encode
  paths were exercised manually.
- Visible Player controls can overlap Clean Subtitle while paused; output video is unaffected.
- Free disk is 1.7 GiB; large source videos/renders remain risky. The 27 GB `uploaded_videos` folder was left untouched
  as instructed.
- `resources/prompts` remains in `.prettierignore` from Phase 3 so the vendored prompt text stays byte-stable.

## Decisions made (not in the docs)

- Cuts are written to temp files and atomically renamed, so cancel/failure never destroys the previous valid cut.
- `cuts.json` keeps valid cuts plus an `errors` map; `edits/<clipId>.json` keeps preset id, style overrides, text
  overrides by clip-word index and optional trim. `clips.json` is never modified by Studio.
- Stale detection hashes clip start/end and the padding used for that cut; a 5 s-padding recut stays valid.
- Default edits are auto-created for selected clips with the default preset so “all selected have an edits file” is
  achievable without a separate create step.
- If an edits file references a deleted preset, saving silently falls back to the default preset instead of failing.
- Preview/thumbnail URLs get a `?v=<cut.createdAt>` cache-buster after a recut because the filename is reused.
- Caption paging uses `createTikTokStyleCaptions` with `combineTokensWithinMilliseconds` and a silence break at the same
  threshold, then splits pages by `maxWordsPerPage`; word indices stay stable for text overrides.
- Caption stroke/shadow/background pixels scale with `height / 1080` so the 320×180 preset previews match the full
  Player and future exports.
- Curated fonts are loaded from `@remotion/google-fonts` with explicit latin weights to avoid downloading every subset.
- `CLIPFORGE_FORCE_CUT_REENCODE=1` is the dev-only flag for testing the fallback; normal runs still try copy first.
- Test project, custom presets, fake favorite/default state and the fake OpenRouter cache were cleaned up; only
  test-created files were touched.

## Questions for Claude

- None blocking. Phase 5 can add watermark/aspect/export on top of the existing composition props and cuts.

## Dependency versions added

- `remotion` **4.0.548** (exact)
- `@remotion/player` **4.0.548** (exact)
- `@remotion/captions` **4.0.548** (exact)
- `@remotion/google-fonts` **4.0.548** (exact)
- Existing `@remotion/install-whisper-cpp` remains **4.0.548**.
