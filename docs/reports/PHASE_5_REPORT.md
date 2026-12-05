CLIPFORGE_REPORT phase=5

## Summary

Phase 5 completes **Clip Studio delivery**: custom caption-safe Player controls (R4.1), image/text watermarks with
profiles/default/apply-all, five aspect ratios with crop/pan, fit-blur and fit-black framing, and a real export
pipeline. `render-worker` runs in an Electron `utilityProcess`, bundles Remotion with a content-hashed cache, downloads
and reuses Chrome Headless Shell, renders with VideoToolbox (`libx264` fallback), verifies every MP4 with ffprobe, writes
`exports.json`, and drives a per-item export queue with progress/cancel/open/reveal. Three real exports were rendered at
9:16, 16:9 and 1:1 with the requested presets/watermarks, and nine comparison frames were committed. Final checks:
**254 tests passing across 37 files**, typecheck/lint/build green.

## Implemented (by feature ID)

- **R4.1 Caption-safe controls — done.** The Player is rendered with `controls={false}` and a slim custom bar sits
  **below** the video: play/pause, scrubber, current/total time, mute, loop, fullscreen and the existing Space/←/→/J/K/L
  shortcuts. Captions near the bottom are never covered while paused.
- **F4.6 Watermark — done.** Image (PNG/JPG/WebP/SVG) and text watermarks; image files are copied into
  `userData/watermarks/`. Position 3×3, margin % of the short side, image width/text size %, opacity, stroke/shadow for
  text, on/off per clip, live Player preview and profile-card previews. Named profiles persist in
  `userData/watermark-profiles.json`; save/rename/delete/set-default and “Apply to all selected clips” work. New clips
  inherit the default profile. The watermark layer sits above video/framing and below captions.
- **F4.7 Format — done.** Source · 16:9 · 9:16 · 1:1 · 4:5 with fixed output sizes 1920×1080, 1080×1920, 1080×1080,
  1080×1350 and source (capped at 1920 long side), plus “Match source long side”. Crop-center has horizontal and
  vertical pan (0–100%, default 50). Fit-blur renders a muted blurred/darkened cover copy behind a fit copy; fit-black
  letterboxes/pillarboxes. Output width/height come from `calculateMetadata`; captions/watermarks use output-frame
  coordinates and caption text wraps at 90%. All settings are per clip in the edits file and update the Player live.
- **F4.9 Apply to all — done.** Preset apply-all already existed; watermark profile and format now each have their own
  “Apply to all” action.
- **F4.10 Export — done.** `src/render-worker/index.mjs` runs in `utilityProcess` and speaks MessagePort-style
  `render`/`cancel`/`progress`/`done`/`error` messages. Main computes a content hash of `src/remotion` + `src/shared` +
  Remotion version, keeps `userData/remotion-bundle/<hash>/`, deletes older hash folders, and the worker reuses
  `index.html` when present. `ensureBrowser()` downloads/reuses Chrome Headless Shell. Rendering uses:
  h264/AAC, JPEG frames q90, `hardwareAcceleration: 'if-possible'` with 10M (1080p) / 12M (long-side portrait)
  video bitrate, `chromiumOptions: { gl: 'angle' }`, 512 MB offthread cache, configurable concurrency (measured fastest
  default **6**), `makeCancelSignal()`, progress/ETA events, and a `libx264 -crf 18 -preset veryfast` fallback if the
  hardware render throws. Outputs are atomically renamed into `output/<project-slug>/NN-topic.mp4` with `-2` collision
  suffixes. `exports.json` records clip, file, size, duration, aspect, framing, preset, watermark profile, encoder,
  render time, timestamp and stale hash. ffprobe verifies h264/AAC, exact dimensions and duration within one frame.
  The UI adds Export clip / Export all / Open output, a queue with status/progress/cancel/open/reveal, Exported/Re-export
  badges, and a Captions-step “Export at least one clip first” notice. Exports are heavy jobs serialized with cuts and
  whisper.
- **R4.1 + Phase 4 follow-up:** Player controls no longer overlay captions; the Player is also constrained to fit the
  window for tall portrait formats.

## Not done / partially done

- **Packaging the worker is Phase 7.** The worker path is `appPath/src/render-worker/index.mjs` for dev; a packaged app
  must ship it and the browser cache/extraResources.
- **No 15-combination manual export matrix.** Export geometry for all five aspects and all three framings is unit
  tested; real exports exercised 9:16 crop-center, 16:9 source, 1:1 fit-blur, and a live 4:5 fit-black preview.
- **Mute/fullscreen buttons were wired through the Player API but not separately clicked in the final test pass.**
  Play/pause, scrubber, loop and keyboard seeking were exercised.
- **Chrome Headless Shell is downloaded on first export (~140.3 MB; 459 MB unpacked in `node_modules/.remotion`).**
  `npm audit` reports 4 high-severity advisories from the new bundler dependency tree; no runtime issue was observed.
- **Software-vs-hardware timing used one software run triggered by an initial `videoBitrate` type bug**, not a forced
  hardware failure. After the bitrate was passed as a string, VideoToolbox succeeded on all three exports.
- **The test manifest’s `watermarkName` is null** because those records were written before the name field was wired;
  new exports write the profile name. Profile IDs and configs are present.
- **Fit-blur cost was compared across different clips/aspects**, not a controlled same-clip A/B.

## Commits

| Hash (short) | Message |
|---|---|
| `3253099` | chore: save Phase 5 prompt and mark P5 executed |
| `5b5438e` | fix(studio): replace overlay controls with a caption-safe custom control bar (R4.1) |
| `b0cf989` | feat(studio): watermark, format and export backend (F4.6, F4.7, F4.10) |
| `c7f1032` | feat(studio): watermark/format panels, export queue and caption-safe preview (F4.6–F4.10) |
| `c2641dd` | test(studio): cover export geometry, watermark profiles and settings (F4.6–F4.10) |
| `71e1dc8` | docs(studio): mark watermark/format/export complete and add frame captures (F4.6–F4.10) |

Tag: `phase-5-done` → `71e1dc8c8058812c5b26b493718653d82f6ebf14a69923c945364075cbf13a81`

The report/state commit follows.

## Files changed (key ones)

- `src/shared/schemas/studio.ts` — WatermarkConfig/profile, FormatConfig, ExportRecord/manifest, composition props.
- `src/shared/export.ts` — output sizes, crop/fit geometry, watermark anchors, naming/collisions, stable hash, bundle
  hash, ffprobe verification.
- `src/shared/studio/player.ts` — frame clamp/time helpers used by the custom control bar and tests.
- `src/main/services/watermark/index.ts` — profile CRUD/default, image import into app data.
- `src/main/services/export/index.ts` — bundle hash/cache dir, worker lifecycle, progress/cancel, output naming,
  ffprobe verification, manifest writes, open/reveal.
- `src/render-worker/index.mjs` — utilityProcess bundler/renderer, browser, VideoToolbox/software fallback, progress/ETA,
  cancel.
- `src/remotion/ClipComposition.tsx`, `WatermarkLayer.tsx` — aspect/framing/pan, blurred background, watermark layer.
- `src/renderer/src/steps/studio/StudioStep.tsx`, `WatermarkPanel.tsx`, `FormatPanel.tsx` — custom controls, tabs,
  profiles, aspect/framing, export queue.
- IPC/preload/main/store/settings paths — typed watermark/export APIs, queue state, `renderConcurrency`.
- Tests: `export-helpers`, `watermark-store`, updated `studio-service`/`settings`.
- Frames: `docs/reports/phase-5/clip-{1,2,3}-{25,50,75}.jpg`.

## Verification

- **Checks:** `npm run typecheck` pass · `npm run lint` pass · `npm test` **254 passed / 0 failed across 37 files** ·
  `npm run build` pass (renderer JS 2,825.49 kB, CSS 86.91 kB).
- **Test project:** 1:57 YouTube source, Tiny transcript, `studio-clips.json`; three clips (29.48/24.96/40.00 s).
- **Export results (VideoToolbox):**

| Clip | Format | Preset / watermark | File | Size | Render |
|---|---|---|---|---:|---:|
| 1 | 9:16 crop-center, 1080×1920 | Bold Pop · image top-right 70% | `01-creative-commons-in-one-minute-3.mp4` | 35,164,601 B (33.5 MiB) | 30.48 s |
| 2 | 16:9 source 1280×720 | Clean Subtitle · text bottom-left | `02-getting-permission.mp4` | 8,825,843 B (8.4 MiB) | 17.80 s (concurrency 4) |
| 3 | 1:1 fit-blur, 1080×1080 | Boxed · none | `03-six-creative-commons-icons.mp4` | 18,625,910 B (17.8 MiB) | 51.84 s |

  All three: h264 + AAC, exact requested dimensions, duration 29.48/24.96/40.00 s; manifest written to
  `output/phase-5-export-test/exports.json`. A later edit changed clip 2 to Karaoke Yellow and re-exported in **13.39 s**
  (9,978,372 B); the manifest updated to that file/preset.
- **Framing/crops:** 9:16 clip 1 crops center of the 16:9 source at 2.667× cover scale; 1:1 clip 3 fit-blur shows a
  blurred background + fit foreground; a live 4:5 fit-black preview showed correct letterboxing and 1080×1350 output.
- **Concurrency tuning (clip 2, warm bundle, same 16:9 output):** 2 → **25.90 s**, 4 → **17.80 s**, 6 → **15.39 s**.
  Default changed to **6** (`settings.renderConcurrency`, editable in Settings).
- **Hardware vs software:** same clip 1 render: VideoToolbox **30.48 s**; `libx264 -crf 18 -preset veryfast`
  **42.46 s** (triggered by an initial bitrate-format error, not a hardware failure). Hardware wrote 33.5 MiB; software
  7.3 MiB.
- **Bundling/browser:** first cold bundle **5.78 s**, warm bundle **0 ms**; a later source change produced a
  **1.37 s** cold bundle. Chrome Headless Shell downloaded **140.3 MB** on first export; subsequent browser-ready logs
  were **0–1 ms**. First successful export total **78.85 s** including the browser download.
- **Render worker memory:** peak sum of ClipForge NodeService RSS sampled every 200 ms during a clip-2 render:
  **413,296 KB (~404 MB)**. The worker exits after every run (0 leftover NodeService processes).
- **Cancel:** cancelled three queued exports; all ended `cancelled`, no `.render-*` temp files remained and existing
  outputs were intact. Cancel-while-queued and cancel-mid-heavy-job both exercised.
- **Stale export:** changing clip 1 from 9:16 to 4:5 set `exportStale=true` immediately; restoring 9:16 cleared it.
- **Watermark profiles:** created “Test Logo” (image SVG) and “Corner Text”, set the image as default, applied image to
  all clips, restored per-clip text/none, verified Player/outputs. Test Logo appears top-right at 70% in clip 1 frame;
  CLIPFORGE text appears bottom-left in clip 2 frame; clip 3 has none.
- **Apply-to-all:** watermark and format buttons each updated all three clip edits; verified in state, then restored.
- **Frames:** 9 JPEG exports (25/50/75% per clip) committed in `docs/reports/phase-5/`, sizes **27–90 KB** (all ≤120 KB).
  Clip 1 frame 50% visually matches the Player at the same time (Bold Pop, CF top-right, person/caption alignment);
  clip 2 matches Clean Subtitle + CLIPFORGE; clip 3 matches 1:1 fit-blur + Boxed.
- **R4.1:** custom bar rendered below the video; scrubber seek, play/pause, loop, time and keyboard shortcuts worked;
  the paused Player kept bottom captions fully visible.
- **Cleanup:** test project deleted through the app; `~/ClipForge/projects` empty; `~/ClipForge/output/phase-5-export-test`
  removed; watermark profiles/images removed; settings default watermark/last project cleared. Free disk **5.7 GiB**
  (68% used). Chrome Headless Shell cache (~459 MB) stays in `node_modules/.remotion` for future renders.

## Known issues / risks

- Worker/browser packaging is Phase 7. The dev worker is `.mjs`; packaged builds need it and Chrome Headless Shell in
  extraResources or a browserExecutable strategy.
- The first export downloads 140 MB and writes 459 MB of browser cache; free disk is now 5.7 GiB. The 27 GB user
  `uploaded_videos` folder was not touched.
- `npm audit` reports 4 high advisories from the bundler tree; no observed runtime issue.
- Software/hardware timing came from different attempts on the same clip; the software run was triggered by a bitrate
  type bug, not a simulated hardware crash.
- The test manifest’s watermark name is null; profile ID/config and the new code path are present.
- Fit-blur cost is approximate (different clips/aspects), not a same-clip A/B.
- No packaged-app export smoke test yet.

## Decisions made (not in the docs)

- Worker is `src/render-worker/index.mjs` (plain ESM) because `utilityProcess.fork` needs executable JS; the prompt’s
  `index.ts` would require an extra build step. Phase 7 packaging will resolve the path.
- One heavy `studio.export` job per clip; JobManager’s heavy FIFO serializes them while the UI tracks all job IDs in one
  queue. Export all starts one job per selected clip.
- Aspect output sizes follow the explicit table (4:5 = 1080×1350) rather than a literal “long side 1920” for every ratio;
  “Match source” scales the ratio to the source long side, capped at 1920.
- Remotion `videoBitrate` is passed as a string (`10M`/`12M`); numeric values are rejected by the renderer.
- Video layers use a source-sized wrapper with a CSS transform for crop/pan/fit. `OffthreadVideo`’s own width/height
  overrides made direct sizing unreliable in the Player.
- Concurrency 6 is the measured fastest and is the schema default; the Settings dialog exposes 1–8.
- Export stale hash includes clip words, cut hash, trim, preset/style/text overrides, format, watermark and fps.
- Bundle cache hash covers `src/remotion` + `src/shared` contents and Remotion version; only the current hash dir is kept.
- Chrome Headless Shell was downloaded to `node_modules/.remotion` (Remotion default) and kept for future phases.
- Test project, renders, watermark artifacts and test-created settings were cleaned up.

## Questions for Claude

- None blocking. Phase 6/7 can use `exports.json` and the export queue as the source of truth for delivered clips.

## Dependency versions added

- `@remotion/bundler` **4.0.548** (exact)
- `@remotion/renderer` **4.0.548** (exact)
- Existing `remotion`, `@remotion/player`, `@remotion/captions`, `@remotion/google-fonts`,
  `@remotion/install-whisper-cpp` remain **4.0.548**.
