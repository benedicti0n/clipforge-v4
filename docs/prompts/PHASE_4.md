CLIPFORGE_PROMPT_BEGIN phase=4 id=P4

You are OpenCode, building **ClipForge v4** in this repo on Ashesh's Mac M1. Phase 3 was reviewed and **accepted**
(solid parse/validate/snap design and a real fake-server E2E). This is **Phase 4 — Clip Studio: cut, preview,
captions (F4.1–F4.5, F4.8)**. Watermark, aspect ratios and final export are Phase 5; build the composition so they
slot in later.

## Standing rules (every phase)
- **Unattended overnight run.** Ashesh is not present. Never ask Ashesh to choose anything. When any choice comes up,
  take the **recommended / default option** and continue; use non-interactive flags. Log each choice under
  "Decisions made". If something is blocked, work around it, finish the rest, report the blocker, keep the loop going.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`.
- Use Homebrew **node@22**: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Never delete, move or modify Ashesh's own files.** In particular **never touch the `uploaded_videos` folder** (27 GB)
  in the app data directory, or anything else you did not create. Only clean up files you created for testing.
- **Disk ≈ 963 MiB free.** Test only with the 1:57 public test video and clips of ≤ 60 s. Every write goes through
  `ensureFreeSpace`.
- All `remotion` / `@remotion/*` packages at **4.0.548 exact** (same as `@remotion/install-whisper-cpp`).
- `git pull` first (Claude updated ARCHITECTURE §9 for the smart cut in `9b0850c`).

## Phase 3 review follow-up (first, one commit)
- **R3.1** Run history must refresh immediately after **any** run ends (success, failure, cancel, fix-up, continue),
  not only after the next success. Test it.

## Key design decision for this phase: smart cut (taken on Ashesh's behalf; keep it)
Re-encoding every clip during the cut and then again at export wastes time and disk on an M1 with ~1 GB free.
So **F4.1 cuts with stream copy, and Remotion trims precisely**:
1. For each selected clip, compute `wantStart = startTime − padding`, `wantEnd = endTime + padding` (clamped to source).
2. Find the last video keyframe ≤ `wantStart` with
   `ffprobe -v error -select_streams v:0 -skip_frame nokey -show_entries frame=pts_time -of csv=p=0
   -read_intervals (wantStart−20)%(wantStart+0.5)`. Pure parser, unit tested.
3. `ffmpeg -ss KEYFRAME_S -i source -to (wantEnd − KEYFRAME_S) -map 0:v:0 -map 0:a:0? -c copy
   -avoid_negative_ts make_zero -movflags +faststart project/clips/raw/NN-slug.mp4` (mp4 for H.264/HEVC sources;
   `.webm` for VP9/AV1 webm sources). Use argument arrays.
4. Store per clip `cut = { path, cutStartMs: keyframeMs, cutEndMs, codec, sizeBytes, mode: 'copy' }`. The composition
   later uses `trimBefore = round((clipStartMs − cutStartMs) / 1000 × fps)` so playback starts exactly on the clip.
5. **Fallback** to a VideoToolbox re-encode (`-hwaccel videotoolbox`, `-c:v h264_videotoolbox -b:v 8M -c:a aac -b:a 192k`,
   then libx264 `-preset veryfast -crf 20`) only if stream copy fails or the container/codec isn't playable in Chromium
   (e.g. mkv with an unsupported codec). Then `mode: 'reencode'` and `cutStartMs = wantStart`.
6. Disk preflight per clip = `source bitrate × duration × 1.1` (+ margin). Cuts are a **heavy** job, run in a queue,
   with per-clip progress, cancel (removes partial file) and "Re-cut" per clip.
7. Thumbnail per clip: `ffmpeg -hwaccel videotoolbox -ss CLIP_START_S -i source -frames:v 1 -vf scale=320:-2` →
   `project/clips/thumbs/NN.jpg`.
8. Cuts start automatically when Clip Studio opens and selected clips have no valid cut (stale if clip times changed:
   compare a hash of start/end/padding). Report timing per clip.

## Phase 4 scope
Read `docs/FEATURES.md` F4.x and `docs/ARCHITECTURE.md` §9 and §12.

### Remotion setup
- Add `remotion`, `@remotion/player`, `@remotion/captions`, `@remotion/google-fonts` at **4.0.548 exact**.
- `src/remotion/` (alias `@video/*`, not `@remotion/*`, since that alias broke vitest before): `Root.tsx` registering
  `ClipComposition` with `calculateMetadata`, `index.ts` with `registerRoot` (used by Phase 5's render worker),
  `ClipComposition.tsx`, `captions/`, `presets/`.
- `ClipComposition` props (zod schema in `src/shared/schemas/studio.ts`):
  `{ videoSrc, fps, width, height, cutStartMs, clipStartMs, clipEndMs, words, caption: CaptionStyle,
     captionOverrides, watermark: null, aspect: 'source', framing: 'crop-center' }` (watermark/aspect are Phase 5 but
  keep the props). Duration = `(clipEndMs − clipStartMs)` in frames at source fps.
- Video layer: the `OffthreadVideo` component with `trimBefore` (frames) from the smart cut; `pauseWhenBuffering`. Video URL from
  `api.media.url()`.
- CSP: allow `font-src https://fonts.gstatic.com` and `style-src https://fonts.googleapis.com` for Google Fonts, plus
  the MediaServer origin for media.

### Captions
- Words for a clip = words within `[clipStartMs, clipEndMs]`, shifted so 0 = clip start. Normalize text so every word
  except the first on a page starts with a space (whisper `toCaptions` already does this; SRT-approximated words do
  not). Pure function, unit tested.
- Paging with `createTikTokStyleCaptions({ captions, combineTokensWithinMilliseconds })`, then enforce the preset's
  max words per page by splitting long pages. One `Sequence` per page; active word highlighting from token times.
- **6 built-in presets** (data in `src/remotion/presets/*.ts`, validated by a zod `CaptionStyle` schema):
  1. **Bold Pop**: Montserrat 900, white, active word yellow `#FFD400`, 6 px black stroke, scale-pop on active word,
     bottom 18%, max 4 words.
  2. **Karaoke Yellow**: Poppins 800, white words fill to yellow as they're spoken (left-to-right), bottom 20%, 6 words.
  3. **Clean Subtitle**: Inter 600, white on 70% black rounded box, no animation, bottom 8%, up to 2 lines/12 words.
  4. **Boxed**: Archivo Black uppercase, active word on a colored pill (`#7C7FF2`), middle 60%, 3 words.
  5. **Minimal Lowercase**: DM Sans 500 lowercase, soft shadow, fade-in per page, bottom 12%, 5 words.
  6. **Bold Impact**: Anton uppercase, very large, active word green `#3DDC84`, bounce, middle 50%, 2 words.
- Style fields: fontFamily (curated list of ~12 Google fonts), fontSize (as % of video height so it scales across
  sizes), fontWeight, textColor, activeColor, strokeColor/Width, shadow, background (color, opacity, radius, padding),
  uppercase/lowercase, position (top/middle/bottom + offset %), maxWordsPerPage, combineMs, animation
  (`none | pop | karaoke | bounce | fade | box`).
- **Preset picker**: a row of preset cards, each with a live mini-preview (render the caption component over a gray
  frame, no video), one click applies to the current clip. "Apply to all clips" button.
- **Preset editor**: side panel to tweak every field with live Player update; "Save as custom preset" (name) →
  `userData/caption-presets/ID.json`; rename/delete custom; "Set as default" (settings).

### F4.2–F4.3 Studio layout + preview
- Left sidebar: clip list (thumbnail, #, topic, duration, virality/value chips, cut status: queued / cutting % /
  ready / error + Re-cut). Click to open.
- Center: Remotion `Player` sized to fit, controls, loop toggle, keyboard (space, ←/→ 1 s, J/K/L), current time /
  duration in `mm:ss`. Below it, a caption page strip (click a page to seek).
- Right: tabs **Captions** (preset picker + editor) and **Clip** (topic, scores, fine trim). Phase 5 will add
  **Watermark** and **Format** tabs; leave placeholders saying "Coming in Phase 5".
- Per-clip state saved to `project/clips/edits/CLIP_ID.json` (preset id + overrides, caption text overrides, trim).
  Debounced saves.

### F4.5 Caption text edits
- In the caption page strip, double-click a page to edit its words inline (same word count enforced, or allow merging
  by editing text: keep timing by redistributing within the page). Overrides stored by word index in the edits file;
  "Reset text" button. Timing never changes.

### F4.8 Fine trim
- In the Clip tab: start/end nudge buttons (−0.5 s / +0.5 s) and numeric inputs, clamped to the cut range
  (`cutStartMs` … `cutEndMs`); updates the Player instantly; saved in the edits file (clips.json unchanged).
  If the user needs more than the padding allows, show "Re-cut with more padding" which re-runs the cut for that clip
  with padding +5 s.

### Mark step
- `studio` = `done` when all selected clips have a ready cut and an edits file (export comes in Phase 5, then Captions
  unlocks after the first export; for now mark Clip Studio done to keep the stepper flowing).

## Testing (unattended, low disk)
- Make a test project from the 1:57 public video, transcribe with Tiny, then **upload a hand-made clips.json** (fixture
  in `tests/fixtures/studio-clips.json`) with 3 clips of 20–45 s (bucket warnings are fine).
- Verify: smart cut sizes and times (report each), keyframe offset and `trimBefore` math correct (first spoken word in
  the Player lines up with the caption), all 6 presets visually (take a screenshot per preset with the app's own
  `webContents.capturePage()` into `docs/reports/phase-4/` — **compress to JPEG ≤ 150 KB each** and commit them),
  custom preset save/rename/delete/default, caption text override, fine trim, re-cut with more padding, cancel cut.
- **M1 numbers:** smart-cut time per clip (copy mode), fallback re-encode time for one clip with VideoToolbox (force it
  with a dev flag), Player smoothness (measure dropped frames over 10 s playback via `requestVideoFrameCallback` or
  Player events), renderer memory.
- Unit tests: keyframe parser, cut-plan math (padding, clamps, trimBefore), stale-cut hash, word→clip captions
  (shift, normalization, max words split), preset schema validity for all 6, edits store, trim clamps, R3.1.
- Delete test projects via the app afterwards (cuts go with them); report free disk.

## Acceptance checklist (Claude verifies)
- [ ] R3.1 fixed with test.
- [ ] Remotion 4.0.548 exact everywhere; `src/remotion` composition + root registered.
- [ ] Smart cut (copy) works with correct keyframe offset; re-encode fallback works; preflight, queue, cancel, re-cut.
- [ ] Player previews each clip starting exactly at the clip start with word-synced captions.
- [ ] 6 presets look right (screenshots committed); editor + custom presets + default work.
- [ ] Caption text edits and fine trim persist per clip.
- [ ] M1 timings in the report.
- [ ] typecheck, lint, tests pass; TODO + FEATURES updated.

## Finish the phase (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_4.md`; add `P4` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits referencing F4.x / R3.1; push to `main`; tag `phase-4-done`; push the tag.
3. Write `docs/reports/PHASE_4_REPORT.md` (HANDOFF template, all commit hashes, M1 timings, screenshot list). Commit,
   push. Update `handoff-state.json` (`lastReportPhase: 4`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=4`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P5` (or `id=P4-FIX1`). If found and not in `executed`, copy the text
   between the markers exactly, paste it into this OpenCode terminal and run it. If not found or
   `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty checks in a row (~4 h), stop and print
   `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P4
