CLIPFORGE_PROMPT_BEGIN phase=5 id=P5

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 4 was reviewed and **accepted**
(smart cuts at ~0.5 s per clip, 0 dropped frames in the Player, presets look good in the screenshots). This is
**Phase 5 — Clip Studio: watermark, format and export (F4.6, F4.7, F4.9, F4.10)**.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`.
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete, move or modify Ashesh's own files**, in particular the `uploaded_videos` folder in app data. Only
  clean up files you created for testing.
- **Disk ≈ 1.7 GiB free.** Test only with the 1:57 public test video and clips ≤ 45 s. Every write goes through
  `ensureFreeSpace`. Delete test renders at the end (keep only the small JPEG frames you commit).
- All `remotion` / `@remotion/*` packages at **4.0.548 exact** (add `@remotion/bundler` and `@remotion/renderer` at that
  version).

## Phase 4 review follow-up (first, one commit)
- **R4.1 Player controls cover low captions.** Render the Remotion `Player` with `controls={false}` and build a slim
  custom control bar **below** the video (play/pause, scrubber, time, loop, mute, fullscreen) using the Player ref API
  and its events. Keep all existing keyboard shortcuts. Captions near the bottom must be fully visible while paused.

## Phase 5 scope
Read `docs/FEATURES.md` F4.6, F4.7, F4.9, F4.10 and `docs/ARCHITECTURE.md` §2, §9 and §12.

### F4.6 Watermark (new right-panel tab "Watermark")
- Types: **image** (PNG / JPG / SVG / WebP; copied into `userData/watermarks/ID.ext`, which is already a MediaServer
  root) or **text** (font from the curated list, weight, color, optional stroke/shadow).
- Settings: position on a 3×3 grid, margin (% of the short side), size (% of output width for images, % of height for
  text), opacity (0–100%), on/off per clip.
- **Profiles**: save / rename / delete named watermark profiles in `userData/watermark-profiles.json`; "Set as default"
  (settings). New clips get the default profile; "none" is allowed.
- Composition: a `Watermark` layer above video and below captions; Remotion `Img` for images (MediaServer URL) and text
  via the same font loader as captions. Zod schema `WatermarkConfig` in `src/shared/schemas/studio.ts`.
- Live in the Player; mini preview in each profile card.

### F4.7 Format (new right-panel tab "Format")
- Aspect: **Source · 16:9 · 9:16 · 1:1 · 4:5**. Output size (long side 1920 unless "Match source"): 16:9 → 1920×1080,
  9:16 → 1080×1920, 1:1 → 1080×1080, 4:5 → 1080×1350, Source → source size. Don't exceed 1920 on the long side.
- Framing when the aspect differs from the source:
  - **crop-center** (default for 9:16 / 1:1 / 4:5) with a **horizontal pan slider** (0–100%, default 50) so a speaker
    who isn't centered can be framed; vertical pan too for 16:9-from-portrait.
  - **fit-blur**: blurred, darkened, scaled-to-cover copy behind a fit-to-frame copy (use a CSS `filter: blur()` on a
    second `OffthreadVideo`; note its render cost in the report).
  - **fit-black**: letterbox/pillarbox.
- Composition gets `width`/`height` from `calculateMetadata` based on aspect; captions and watermark position relative
  to the output frame; caption text wraps at 90% width.
- Per-clip, saved in the edits file; Player updates live.

### F4.9 Apply to all
- "Apply to all selected clips" for watermark profile and format (preset apply-all already exists). One button per tab.

### F4.10 Export (render worker)
- **render-worker** (`src/render-worker/index.ts`) runs in an Electron `utilityProcess` and talks to main over
  `MessagePort` messages: `bundle`, `render`, `cancel`, `progress`, `done`, `error`.
- **Bundling**: `@remotion/bundler` `bundle({ entryPoint: src/remotion/index.ts, webpackOverride })` with aliases for
  `@shared` and `@video`. Cache the bundle in `userData/remotion-bundle/HASH/`, where HASH = a hash of the files under
  `src/remotion` + `src/shared` + the Remotion version; reuse it when unchanged; delete older bundle folders. Report the
  cold and warm bundle times. (A build-time bundle for packaged apps is Phase 7.)
- **Browser**: `ensureBrowser()` (Chrome Headless Shell, arm64) on first export with `ensureFreeSpace(~300 MB)`,
  streamed into the job log.
- **Render**: `selectComposition` + `renderMedia` with:
  - `codec: 'h264'`, `audioCodec: 'aac'`, `imageFormat: 'jpeg'`, `jpegQuality: 90`;
  - **`hardwareAcceleration: 'if-possible'`** (VideoToolbox). With hardware encoding, `crf` doesn't apply, so set
    `videoBitrate` by output height (1080p ≈ 10M, 1920 long side portrait ≈ 12M) and fall back to software
    `crf: 18`, `x264Preset: 'veryfast'` if hardware fails. Log which encoder was actually used;
  - `concurrency`: measure 2, 4 and 6 on the M1 for one clip and **make the fastest the default** (setting
    `renderConcurrency`, editable in Settings);
  - `chromiumOptions: { gl: 'angle' }` (recommended on macOS);
  - `offthreadVideoCacheSizeInBytes` = 512 MB to keep memory bounded on 8 GB Macs;
  - `cancelSignal` from `makeCancelSignal()`; `onProgress` → job progress (rendered + encoded frames, ETA).
- Input props = the same `ClipCompositionProps` the Player uses (single source of truth). Video via MediaServer URL.
- **Output**: `outputDir/PROJECT_SLUG/NN-topic-slug.mp4` (slugify, max 60 chars, `-2` suffix on collision). Render to a
  temp file and rename. Disk preflight: `bitrate × duration × 1.2`. Write `outputDir/PROJECT_SLUG/exports.json` (clip id,
  file, size, duration, aspect, preset, watermark, encoder, render time, created at).
- **Verify** each export with ffprobe: h264 video, aac audio, expected width/height, duration within ±1 frame of the
  trimmed clip. Show a warning if any check fails.
- **UI**: "Export clip" (current) and "Export all selected" buttons in the Studio header; an export queue panel (status,
  progress %, ETA, encoder, cancel per item, open file, reveal in Finder); "Open output folder" button. Exports are
  **heavy** jobs (one at a time with whisper/cut).
- Clip list shows an "Exported" badge with time; re-export when edits changed after export (stale hash of props).
- Step logic: the Captions step needs at least one export to be useful; if no export exists yet, the Captions step
  shows "Export at least one clip first" (don't re-lock it).

## Testing (unattended, low disk)
- Test project from the 1:57 public video (Tiny transcription, the `studio-clips.json` fixture). Render:
  1. clip 1, **9:16 crop-center**, Bold Pop, image watermark top-right 70% opacity;
  2. clip 2, **16:9 source**, Clean Subtitle, text watermark bottom-left;
  3. clip 3, **1:1 fit-blur**, Boxed, no watermark.
- For each: ffprobe output, size, render wall time, render fps, encoder used. Extract 3 frames (25%, 50%, 75%) per
  export as JPEG ≤ 120 KB to `docs/reports/phase-5/` and commit them. Compare them against the Player for the same
  frames (captions, watermark, framing should match).
- **M1 numbers:** cold/warm bundle time, ensureBrowser time, render fps at concurrency 2/4/6 (same clip), hardware vs
  software encode time for one clip, peak memory of the render worker, fit-blur cost vs crop-center.
- Test cancel mid-render (no partial file left) and re-export after an edit.
- Unit tests: output size per aspect, framing math (crop/pan offsets, fit sizes), watermark position math, slug +
  collision naming, bundle hash and cache reuse decision, export manifest, stale export hash, ffprobe verification,
  R4.1 control bar helpers.
- Delete the test project and its renders afterwards; report free disk.

## Acceptance checklist (Claude verifies)
- [ ] R4.1 custom control bar; captions never covered.
- [ ] Watermark image/text, profiles, default, per-clip on/off, live preview.
- [ ] 5 aspects × 3 framings with pan; output sizes correct; live preview.
- [ ] Apply-to-all for watermark and format.
- [ ] Render worker in utilityProcess; cached bundle; VideoToolbox used (logged) with software fallback; tuned
      concurrency default; cancel; queue; outputs verified by ffprobe and written to the output folder with a manifest.
- [ ] Frame captures committed and matching the Player.
- [ ] M1 timing table in the report.
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated (F4.6, F4.7, F4.9, F4.10).

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_5.md`; add `P5` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F4.x / R4.1; push to `main`; tag `phase-5-done`; push the tag.
3. Write `docs/reports/PHASE_5_REPORT.md` (HANDOFF template, all commit hashes, M1 timing table, frame list). Commit,
   push. Update `handoff-state.json` (`lastReportPhase: 5`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=5`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P6` (or `id=P5-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P5
