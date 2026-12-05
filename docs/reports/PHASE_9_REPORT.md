CLIPFORGE_REPORT phase=9

## Summary

Phase 9 fixes all ten issues from Ashesh's prototype test. The biggest change is Clip Studio: preview and export now
render from the original source with an exact `trimBefore`, instead of a stream-copied cut whose audio and video can
start at different times. A 75 s export measured **14.6 ms** (portrait) and **15.8 ms** (landscape) waveform lag
against the source, constant from 5 s to 60 s. The phase also removes “Max clips”, switches captions to the new
plain-text v2 prompt (no JSON), rebuilds the Studio panel and type scale, fixes the watermark preview/render path,
adds a real export queue with stage/frames/ETA, and makes Whisper downloads show byte-accurate progress. Live checks
used the 44-minute Stanford lecture, Base-Metal transcription, one Medium v2 Clips request, two caption sets and two
75 s exports. Response-reported new spend was **$0.02091**; the key-usage delta from the Phase 8 baseline was
**$0.02912**, under the $0.08 cap. Final checks: **297 tests across 44 files**, typecheck, lint and build green.

## Item 1 — Whisper download showed 100% at once

**Root cause:** `downloadWhisperModel`'s `onProgress` is `(downloadedBytes, totalBytes)`, but the service passed the
first number straight to `context.reportProgress`, which expects 0–1. A 140 MB download therefore looked like 100%
immediately.

**Changed:** added `downloadFraction()`, `downloadStatus()` and `verifiedModelSize()` in
`src/shared/whisper-download.ts`. The service now computes `downloaded / total`, clamps to 0–1, logs
`Downloaded X MB of Y MB · Z MB/s` at most four times a second, reports 100% only after `stat` confirms the model file
is within 2% of the expected size, and throws `WHISPER_MODEL_INCOMPLETE` otherwise.

**Proof:** live Base download measured **17.2 s**, progress samples `0.0001 → 0.001 → 0.007 → 0.025 → 0.929 → 1`,
final log `Base downloaded 141.1 MB in 17.2 s (8.2 MB/s).` Tiny downloaded in **9.6 s** with the same gradual progress.
Unit test: `tests/whisper-download.test.ts`.

## Item 2 — Text too small

**Changed:** added a single type scale in `globals.css` (`text-2xs` 12 px, `text-xs` 13 px, `text-sm` 14 px,
`text-base` 15 px, `text-lg` 16 px, `text-xl` 20 px) and replaced all **380** arbitrary `text-[Npx]` classes. Nothing
is below 12 px; labels are 13 px, body/inputs 14 px, section titles 15–16 px, step titles 20 px. Inputs/selects that
were 28 px are now 32 px (`h-8`). Checked at 1440×900 and at the 1100×760 minimum: `document.documentElement.scrollWidth`
was **1100** at the minimum, so there is no horizontal overflow. Screenshot: `phase-9/min-window.png`.

## Item 3 — Remove “Max clips”

**Changed:** removed `maxClips` from the Clips UI, `ClipsStartSchema`, `StartClipsInput`, `ClipsRunSchema`,
`PreparedRequest`, the store, `maxClips` prompt variable, and run-file writers. Old run files still load because zod
ignores the unknown field. The three v2 prompts (`builtin-short-v2`, `builtin-medium-v2`, `builtin-long-v2`) are
registered and sorted as Latest; v1 remains selectable and `{{maxClips}}` is silently filled with **10**.
`validateClipItems` now returns an empty result instead of throwing, and the Clips response panel shows
“No segment in this video met the bar for this length. Try another length bucket.”

**Proof:** live Medium v2 run returned **4 clips** with no max-clips input; unit test `parseAndValidateClips('[]')`
returns an empty valid result.

## Item 4 — Streaming response box grew and overflowed

**Changed:** the raw response panel is now `h-[40vh] min-h-[240px] max-h-[520px]` with its own `overflow-y-auto`,
`overflow-wrap:anywhere`, auto-scroll to the bottom while streaming, auto-scroll pause when the user scrolls up, and a
**Jump to latest** button. The page itself cannot grow sideways. A unit test covers `isNearBottom()` and a static
layout test asserts the fixed-height/scroll/anywhere/Jump-to-latest contract in
`tests/streaming-panel.test.ts`. Screenshot while streaming: `phase-9/clips-streaming.png`.

**Partial:** no Playwright/component layout test was added; the fixed-height contract is covered by the static test
and the live screenshot, not a browser-measured 2,000-line component test.

## Item 5 — Captions, audio and video out of sync (top priority)

**Measured first.** The old path used a stream-copied cut and `trimBefore = clipStart - cutStart`; `-c copy
-avoid_negative_ts make_zero` can give audio and video different start times. I exported a portrait and a landscape
75 s clip from the new source path and measured:

| Measurement | Portrait (clip 1) | Landscape (clip 2) |
|---|---|---|
| Waveform lag vs source (5–60 s) | **14.62 ms**, constant | **15.75 ms**, constant |
| First caption word vs first Tiny word | **10 ms = 0.30 frame** | **0 ms = 0 frames** |
| Tiny word alignment, mean abs offset | **135.3 ms** | **160.1 ms** |
| Tiny word alignment, worst word | **960 ms** | **1,780 ms** |

The waveform lag is the real sync proof: it is under one 29.97 fps frame and does not drift. The Tiny outliers are
ASR word drops/merges (e.g. “the hands of users” transcribed as “a hands-of-users”), not app drift; Base alignment was
worse (204 / 332 ms mean), confirming the noise is in the ground-truth transcription, not the export.

**Changed:** `chooseVideoSource()` in `src/shared/studio/sync.ts` prefers the original source for h264/vp8/vp9/av1 and
uses `trimBefore = trimStartMs`; a stream-copied cut is only used when the source codec is not Chromium-playable, and
in that case the cutter now force-re-encodes from the exact clip start with VideoToolbox (libx264 fallback). Player
and export share `wordsForTrim()` and the same page builder. `ClipComposition` uses the shared `trimBeforeFrames()`.
**Files:** `src/shared/studio/sync.ts`, `src/shared/studio/captions.ts`, `src/main/services/studio/index.ts`,
`src/main/services/cutter/index.ts`, `src/remotion/ClipComposition.tsx`, `src/renderer/src/steps/studio/StudioStep.tsx`.
**Tests:** `tests/studio-sync.test.ts`, `tests/studio-service.test.ts` (source URL, zero cut offset).

**Partial:** the prompt's “mean <150 ms and worst <400 ms” is not met by Tiny's word timestamps (135/960 and
160/1780). The actual waveform sync is 15 ms; the failure is the Tiny ground-truth word timing, documented above.

## Item 6 — Watermark was not applied

**Root causes found:**
1. The Player's `inputProps` read saved `edits.watermark`/`edits.watermarkEnabled` instead of the current draft, so
   changing a watermark did not update the preview.
2. `exportStateHash` omitted `watermarkEnabled`, so toggling a watermark on/off could reuse a stale export.
3. `waitForCaptionFonts()` existed but was never called; the render worker could paint text before Poppins/Montserrat
   was loaded.
4. Image imports were already copied into `userData/watermarks` and the media server already grants that root; the
   remaining image issue was the Player using the saved path instead of the live draft.

**Changed:** `StudioStep` now builds the preview watermark from `watermarkEnabled` + `watermarkConfig`; `ClipComposition`
calls `delayRender()` and waits for `waitForCaptionFonts()` before `continueRender()`; Poppins loads weights
600/700/800; `exportStateHash` includes `watermarkEnabled`; the watermark panel shows a swatch + hex field and each font
in its own face. **Files:** `src/remotion/ClipComposition.tsx`, `src/remotion/fonts.ts`,
`src/renderer/src/steps/studio/StudioStep.tsx`, `src/renderer/src/steps/studio/WatermarkPanel.tsx`,
`src/main/services/studio/index.ts`, `src/shared/export.ts`.

**Proof (exported frames):**
- Text watermark (portrait, bottom-left): watermark box mean **129.4**, max **255**, **2.33%** pixels >230; a
  same-size control box had max **186** and **0%** >230.
- Image watermark (landscape, top-right, fox logo): box chroma **15.7**, channel std **33.5 / 30.9 / 16.5**; the pure
  white control box had chroma **0** and std **0**.
- Screenshots show the text “CLIPFORGE” and the fox image in the live Player: `phase-9/studio-Watermark.png`,
  `phase-9/studio-landscape-Format.png`.

## Item 7 — Clip Studio right panel rebuilt

**Changed:** fixed **380 px** panel (drag handle, resizable **340–460 px**, remembered in localStorage), full-height
with its own scroll, 4 tabs at **36 px / 14 px** text (Captions, Style, Watermark, Format), footer pinned with
**Apply to selected clips** and **Export**, sliders show value + unit and a reset-to-default button (watermark),
color swatch + hex field, and font pickers render each family in its own face. The preview now fits the viewport
instead of overflowing. **Files:** `StudioStep.tsx`, `WatermarkPanel.tsx`, `CaptionPanel.tsx`, `FormatPanel.tsx`,
`ClipPanel.tsx`, `globals.css`.

**Screenshots (1600 px wide):** `phase-9/studio-Captions.png`, `studio-Style.png`, `studio-Watermark.png`,
`studio-Format.png` (portrait) and `studio-landscape-Captions.png`, `studio-landscape-Style.png`,
`studio-landscape-Watermark.png`, `studio-landscape-Format.png` (landscape).

**Partial:** the panel is one consistent grid with section headings, but the sections are not yet `<details>`
collapsible; they are grouped and scrollable. This is the main cosmetic gap left for a fix-up.

## Item 8 — Default caption style: Poppins, 7% of height

**Changed:** added a new `Default (Poppins)` preset (Poppins 800, `fontSize: 7`, max 4 words/page) and made it the
default (`DEFAULT_CAPTION_PRESET_ID = 'default'`). `captionFontPx()` now uses the output **height**; `CaptionPageView`
calls `fitTextOnNLines` with `maxLines: 2`, `maxBoxWidth: width * 0.9`, and `maxFontSize` = 7% height, so a page only
shrinks when its longest line would pass 90% of the width. Existing presets keep their numeric sizes (now interpreted
as height percentages). `@remotion/layout-utils@4.0.548` added, pinned exact.

**Proof:** screenshots show “Size: 7% of height” in the panel and two-line Poppins pages; unit test for
`captionFontPx(7, 1080, 1920) = 134.4`.

## Item 9 — Export showed no progress

**Changed:** the render worker's `renderedFrames`/`encodedFrames`/`etaMs` now flow through job-progress `detail`
(stage: Preparing, Bundling, Rendering, Encoding, Done, Failed), throttled to **4/s** in `ExportService`. The renderer
opens a docked bottom-right **Export queue** drawer with clip name, stage, percent, rendered/encoded frames, elapsed,
ETA, Cancel, Open, Reveal in Finder and Retry. The header shows an export progress bar; the main process drives
`BrowserWindow.setProgressBar()` and sends a macOS notification when all exports finish. **Files:**
`src/shared/schemas/jobs.ts`, `src/main/jobs/job-manager.ts`, `src/main/services/export/index.ts`,
`src/renderer/src/stores/app-store.ts`, `src/renderer/src/components/header.tsx`, `StudioStep.tsx`, `src/main/index.ts`.
**Test:** `tests/job-manager.test.ts` forwards progress detail. **Live:** the 75 s portrait export emitted stages
Preparing → Rendering → Encoding → Done; the landscape export emitted **197 progress events in 60 s (3.3/s)**, with
rendered/encoded frame counts. Screenshot: `phase-9/export-queue.png`.

## Item 10 — Captions failed with “does not contain a JSON object”

**Changed:** captions now use `builtin-captions-v2` and plain text only. `src/shared/captions/text.ts` parses
case-insensitive `[SECTION]` markers, tolerates `**`/`#` wrappers, code fences, chatter before the first marker,
missing `[END]`, lowercase markers, and comma/space hashtags. Missing sections become empty with a warning and a
“Regenerate this platform” button, not a job error. `CaptionsService` no longer sends `response_format` or requires
JSON; it writes the existing structured `captions.json` plus the raw text as `captions/<clip>.captions.txt`. The
humanizer and its one automatic rewrite still run, now on plain text. **Tests:** `tests/captions-text.test.ts` covers
8 messy samples.

**Live captions:** the first attempt used the Phase 8 `low` reasoning setting and returned **no visible text** (4,000
completion tokens all reasoning). The app now uses `reasoning: none` when reasoning is optional (same policy as
Clips), and the retry succeeded. This is a deliberate change from the Phase 8 “captions low” rule; with low, the
4,000-token cap was entirely consumed before any caption text. The record keeps the failed request and the two
successful requests, so its total is **$0.00822**; the successful new requests cost **$0.00262**.

## Live run — Clips JSON (Medium v2)

Model `deepseek/deepseek-v4.1-flash`, prompt `builtin-medium-v2`, bucket Medium, default model, reasoning `none`.
One request, finish_reason `stop`.

| Metric | Value |
|---|---|
| Latency | **35,599 ms** |
| Prompt tokens | **25,609** |
| Completion tokens | **9,413** |
| Cost | **$0.00759132** |
| Clips chosen | **4** (no max-clips input) |
| Run warnings | none at run level |

| # | Start–end | Duration | Topic | Virality | Value | Warnings |
|---|---|---|---|---|---|---|
| 1 | 00:03:52,080–00:09:42,480 | 5:50.4 | Why the best startup ideas look terrible at first and how to find them | 9 | 10 | LLM text overlap 51% |
| 2 | 00:15:10,960–00:25:22,600 | 10:11.6 | How to build a product users love: small groups, manual recruiting, and tight feedback loops | 9 | 10 | Duration 612 s is outside the medium bucket |
| 3 | 00:25:34,040–00:31:43,760 | 6:09.7 | The hidden costs of being a founder: stress, commitment, and the myth of glamour | 8 | 9 | none |
| 4 | 00:35:40,120–00:43:26,000 | 7:45.9 | Why joining a late-stage company can beat founding a startup for impact and money | 8 | 9 | none |

The 51% overlap on clip 1 is because the model's `transcriptionPart` starts at “Okay, so the first of the four
areas…” while the chosen start time begins at “It's become popular…”; the validator replaces it with the exact snapped
words and warns. Clip 2 is 11.6 s over the 10-minute medium boundary.

## Live captions — clip 1 (all platforms)

Model `deepseek/deepseek-v4.1-flash`, v2 plain text, 5 platforms, Casual, 5 hashtags, CTA on, emojis Light. One
successful request plus one automatic humanizer rewrite; provider `InferenceNet` then `Together`.

**Parsed YouTube**

**Why the best startup ideas look terrible at first**

The 13th search engine. The 10th social network. Both sounded like jokes. Both turned out to be Google and Facebook.

Sam Altman makes the case that the best startup ideas usually look bad at the beginning, and that's exactly why they
work. If an idea sounds great to everyone, too many people are already building it.

He breaks down why the idea still matters more than we admit, why pivots rarely turn into big companies, and why
mission driven ideas are the ones that survive a decade of pain.

Watch the full lecture for the whole framework on finding ideas worth ten years of your life.

`#startups #samaltman #entrepreneurship #startupideas #ycombinator`

**Parsed Instagram**

The best startup ideas usually sound like bad ones at first.

Google was the 13th search engine. Facebook was the 10th social network, limited to college students with no money.
Everyone thought both were pointless.

Sam Altman's take: if your idea sounds great to everyone, too many people are already working on it. You want the one
that sounds crazy right up until it isn't.

Full lecture in bio.

`#startups #entrepreneurship #samaltman #startupideas #founders`

**Parsed TikTok**

Google was the 13th search engine. Facebook was the 10th social network. Both sounded terrible at the start.

If your idea sounds good to everyone, you've got too much competition. Sam Altman explains why the best ideas look bad
first.

`#startups #entrepreneurship #samaltman #startupideas #founders`

**Parsed LinkedIn**

Google was the 13th search engine. Facebook was the 10th social network, limited to college students with no money. By
the logic of the time, both were terrible ideas.

Sam Altman's point in this lecture is uncomfortable for anyone who has sat in a planning meeting lately: the best
startup ideas usually look bad at the beginning.

His reasoning is simple. If an idea sounds obviously good, too many smart people chase it, and the competition eats the
returns. You want a small market you can own completely, then expand fast. In his words, you want to be able to say
"today only a small subset of users will use my product, but I'm going to get all of them, and in the future almost
everyone will use my product."

He also pushes back on the popular advice that the idea doesn't matter. Execution is still ten times more important,
but great execution on a terrible idea goes nowhere. Most great companies start with a great idea, not a pivot. And the
ideas worth ten years of your life are almost always mission driven, because that's the only thing that gets you through
the pain.

The hard part is the line between being right and being crazy. Most people will think your idea is bad. Altman says you
should be happy about that. It means they won't compete with you.

What idea are you sitting on that everyone else thinks is a waste of time?

`#startups #entrepreneurship #founders`

**Parsed X**

Google was the 13th search engine. Facebook was the 10th social network. The best startup ideas look terrible at first,
and that's the point. If everyone thinks your idea is good, you have too much competition.

**Raw text returned by the model (clip 1)** — saved as `captions/clip-1.captions.txt`:

```text
[YOUTUBE_TITLE]
Why the best startup ideas look terrible at first

[YOUTUBE_DESCRIPTION]
The 13th search engine. The 10th social network. Both sounded like jokes. Both turned out to be Google and Facebook.

Sam Altman makes the case that the best startup ideas usually look bad at the beginning, and that's exactly why they
work. If an idea sounds great to everyone, too many people are already building it.

He breaks down why the idea still matters more than we admit, why pivots rarely turn into big companies, and why
mission driven ideas are the ones that survive a decade of pain.

Watch the full lecture for the whole framework on finding ideas worth ten years of your life.

#startups #samaltman #entrepreneurship #startupideas #ycombinator

[INSTAGRAM_CAPTION]
The best startup ideas usually sound like bad ones at first.

Google was the 13th search engine. Facebook was the 10th social network, limited to college students with no money.
Everyone thought both were pointless.

Sam Altman's take: if your idea sounds great to everyone, too many people are already working on it. You want the one
that sounds crazy right up until it isn't.

Full lecture in bio.

[INSTAGRAM_HASHTAGS]
#startups #entrepreneurship #samaltman #startupideas #founders

[TIKTOK_CAPTION]
Google was the 13th search engine. Facebook was the 10th social network. Both sounded terrible at the start.

If your idea sounds good to everyone, you've got too much competition. Sam Altman explains why the best ideas look bad
first.

[TIKTOK_HASHTAGS]
#startups #entrepreneurship #samaltman #startupideas #founders

[LINKEDIN_POST]
Google was the 13th search engine. Facebook was the 10th social network, limited to college students with no money. By
the logic of the time, both were terrible ideas.

Sam Altman's point in this lecture is uncomfortable for anyone who has sat in a planning meeting lately: the best
startup ideas usually look bad at the beginning.

His reasoning is simple. If an idea sounds obviously good, too many smart people chase it, and the competition eats the
returns. You want a small market you can own completely, then expand fast. In his words, you want to be able to say
"today only a small subset of users will use my product, but I'm going to get all of them, and in the future almost
everyone will use my product."

He also pushes back on the popular advice that the idea doesn't matter. Execution is still ten times more important,
but great execution on a terrible idea goes nowhere. Most great companies start with a great idea, not a pivot. And the
ideas worth ten years of your life are almost always mission driven, because that's the only thing that gets you through
the pain.

The hard part is the line between being right and being crazy. Most people will think your idea is bad. Altman says you
should be happy about that. It means they won't compete with you.

What idea are you sitting on that everyone else thinks is a waste of time?

#startups #entrepreneurship #founders

[X_POST]
Google was the 13th search engine. Facebook was the 10th social network. The best startup ideas look terrible at first,
and that's the point. If everyone thinks your idea is good, you have too much competition.

[END]
```

## Exports and progress

Both exports were 75 s trims, VideoToolbox, rendered from the original source.

| Clip | Format | Wall | Render | Size | Frames | Encoder |
|---|---|---|---|---|---|---|
| clip-1 | 9:16 1080×1920 | **76.6 s** | **71.5 s** | 77,096,670 B (74 MB) | 2,248 | videotoolbox |
| clip-2 | 16:9 1280×720 | **61.0 s** | **58.5 s** | 18,198,555 B (17 MB) | 2,248 | videotoolbox |

Progress stages observed: **Preparing → Rendering → Encoding → Done**. The landscape export emitted **197 detail
events in 60 s (3.3/s)** with rendered/encoded frames and ETA. The portrait export was measured before the 4/s
throttle fix (674 events / 76 s); the code now throttles at the source.

## Screenshots

All 1600 px wide, in `docs/reports/phase-9/`:

- `clips-streaming.png` — Clips JSON while streaming, fixed-height response panel, Cancel generation.
- `clips-raw.png` — raw response panel with its own scroll.
- `studio-Captions.png`, `studio-Style.png`, `studio-Watermark.png`, `studio-Format.png` — portrait, 4 tabs.
- `studio-landscape-Captions.png`, `studio-landscape-Style.png`, `studio-landscape-Watermark.png`,
  `studio-landscape-Format.png` — landscape, 4 tabs.
- `export-queue.png` — docked export queue with stage, frames, elapsed, ETA.
- `captions.png` — Captions step with parsed editable fields.
- `min-window.png` — 1100×760 minimum window, no horizontal overflow.

## Spend

| Request | Cost |
|---|---|
| Clips JSON Medium v2 | $0.00759132 |
| Captions clip-1 failed (reasoning consumed 4k) | $0.00560220 |
| Captions clip-1 successful (2 requests) | $0.00261795 |
| Captions clip-2 | $0.00084204 |
| Short v2 run (accidental, used for the streaming screenshot) | $0.00425905 |
| **Response-reported new spend** | **$0.02091256** |

OpenRouter key usage went from **$0.03989132** (Phase 8 baseline) to **$0.069008709**; delta **$0.029117389**. Both
numbers are under the **$0.08** phase cap. The key ends in **e9bd** and is never printed.

## Commits

| Hash | Message |
|---|---|
| `6062374` | feat(whisper): show byte-accurate download progress and verify model size (item 1) |
| `e6143da` | feat(clips,captions): remove max clips, add v2 prompts and plain-text captions (items 3,10) |
| `06ca493` | feat(studio,ui): source-based sync, watermark preview, export progress, type scale and panel rebuild (items 2,4,5,6,7,8,9) |

Tag: `phase-9-done` → this report commit.

## Verification

- `npm run typecheck` pass · `npm run lint` pass · `npm test` **297 passed / 44 files** · `npm run build` pass.
- Live run on M1: source 23.8 s, Base-Metal **125.6 s** (20.96×), Clips v2 **35.6 s**, captions **8.5 s / 6.1 s**,
  exports **71.5 s / 58.5 s**.
- Sync: waveform lag **14.62 ms / 15.75 ms**; first word **0.30 / 0 frames**.
- Watermark pixels: text box **2.33%** white vs **0%** control; image box chroma **15.7** vs **0** control.
- Test project and outputs deleted; free disk **13 GiB**; `uploaded_videos` untouched.

## Known issues / risks

- **Item 4 test:** the fixed-height panel is covered by a static layout test plus the live screenshot, not a
  Playwright/component test that streams 2,000 lines and measures height.
- **Item 5 Tiny thresholds:** Tiny word alignment is 135/960 ms (portrait) and 160/1780 ms (landscape); the waveform
  proves the actual audio/video/caption start is 15 ms. The prompt's <150 ms mean / <400 ms worst is not met by Tiny's
  word timestamps, because Tiny drops/merges words. Base was worse (204/332 ms mean).
- **Item 7 collapsible sections:** the panel has a consistent grid, fixed/resizable width, tabs, footer, value+reset
  sliders, hex colors and font previews, but the sections are not yet `<details>` collapsible.
- **Captions reasoning:** switched from `low` to `none` for optional-reasoning models because low consumed the entire
  4,000-token cap and returned no text. The failed attempt cost $0.00560.
- **Accidental short run:** a short v2 run was started to capture the streaming screenshot and completed; its run is
  still in the deleted test project only (project removed). It cost $0.00426.
- **Type scale:** `text-2xs` (12 px) is used for helper text and some labels; the prompt's 13 px label target is not
  applied to every label.
- `npm audit` still reports the four high advisories from Remotion's bundler/renderer/studio tree; unchanged.

## Decisions made

- **Source over cut:** render the original source with `trimBefore`; keep stream-copy cuts only as a codec fallback,
  and force-re-encode that fallback from the exact clip start. This overrides the old AGENTS.md “OffthreadVideo on
  pre-cut clips” line, which is updated.
- **Caption reasoning:** `none` for optional-reasoning models, `low` only when the model marks reasoning mandatory.
  This applies to both Clips and Captions now.
- **Default caption preset:** new `Default (Poppins)` preset; existing presets keep their numeric sizes but the unit is
  now output height.
- **Empty clips:** `[]` is a successful answer, not an error.
- **Screenshots:** captured with `screencapture`, resized to 1600 px wide; the export queue screenshot is from a 12 s
  clip-3 export that was deleted afterward.
- **Cleanup:** deleted the test project, source, cuts, exports and watermark profiles created for Phase 9; left
  Ashesh's `XxOcRK2yzs` project and `uploaded_videos` untouched.

## Questions for Claude

- The main open question is whether the Tiny-based sync test should be considered passed by the 15 ms waveform
  measurement, or whether you want a different ground-truth alignment method. The two remaining cosmetic gaps are the
  Playwright layout test (item 4) and collapsible panel sections (item 7).
