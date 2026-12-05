CLIPFORGE_PROMPT_BEGIN phase=9 id=P9

You are OpenCode, working on ClipForge v4 in this repo on Ashesh’s Mac M1. Ashesh tested the prototype and found 10
problems. This is Phase 9 — Refinement pass 1. Fix every item below, prove each fix with a test or a measured check,
and report. Pull main first: Claude pushed new built-in prompts in commit 4d17aca
(resources/prompts/{short,medium,long}-v2.md and resources/prompts/captions-v2.md).

Standing rules (every phase)
Unattended run. Never ask Ashesh to choose anything; take the recommended / default option and continue; log each
choice under “Decisions made”. If something is blocked, work around it, finish the rest, report it.
Apple Silicon (M1) performance mandate from AGENTS.md (arm64 only, Metal whisper, VideoToolbox, tuned Remotion
concurrency, low memory, report timings). Use Homebrew node@22
(export PATH="/opt/homebrew/opt/node@22/bin:$PATH").
Never delete, move or modify Ashesh’s own files (especially uploaded_videos). Only clean up what you created.
Never print, log, commit or paste the API key (refer to it as “ends in e9bd”).
Cheap models only (default deepseek/deepseek-v4.1-flash). Total real OpenRouter spend for this phase must stay
under $0.08. Stop making requests if you reach it. Use the fake OpenRouter server for every automated test.
All @remotion/* at 4.0.548 exact. Disk is tight (~1.7 GB free): delete your own test outputs as you go.
1. Whisper model download shows 100% at once

src/main/services/whisper/index.ts (downloadModel) passes Remotion’s onProgress value straight into
context.reportProgress. Check the 4.0.548 type of downloadWhisperModel’s onProgress (it gives downloaded and total
bytes, not a 0–1 fraction). Compute downloaded / total, clamp to [0, 1], show “X MB of Y MB” and speed, and report 100%
only when the file is complete and its size is verified. If total is unknown, show an indeterminate bar with MB so far.
Throttle progress events to about 4 per second. Unit test the conversion with a mocked downloader.

2. Text is too small (Clips JSON and everywhere)

Labels like Prompt genre, Prompt version, Output contract and Max clips are unreadable. Set one type scale for the whole
app in the Tailwind theme and use it everywhere: body and inputs 14px, labels 13px medium, helper text 12px,
section titles 15–16px semibold, step titles 20px. Nothing below 12px anywhere (search for text-[9,
text-[10, text-[11, text-xs with custom smaller sizes, and arbitrary px values; replace them). Input and select
heights at least 32px. Check every step at a 1440×900 window and at the minimum window size.

3. Remove “Max clips”; the model decides how many clips
Remove maxClips from the UI, settings, IPC contract, schemas, store, run files and prompt variables (it appears in
about 25 places under src). Old run files that contain it must still load (ignore the field).
Register the new built-in prompts builtin-short-v2, builtin-medium-v2, builtin-long-v2 from
resources/prompts/*-v2.md and make them the default (Latest) for each bucket. Keep v1 selectable for old runs
(v1 still has {{maxClips}}: fill it with 10 silently). The fixed contract is still appended to every prompt.
An empty array [] is now a valid answer: show “No segment in this video met the bar for this length. Try another
length bucket.” instead of an error.
Raise the Clips default clipsMaxTokens only if the estimate needs it, and keep the $0.05 per-request guard.
4. The streaming response box grows and overflows the view

While streaming, the response panel in Clips JSON (and the same pattern in Captions) must have a fixed height
(about 40vh, min 240px, max 520px) with its own vertical scroll and overflow-wrap:anywhere. Auto-scroll to the bottom
while streaming, but stop auto-scrolling when the user scrolls up, and show a “Jump to latest” button. The page itself
must never grow sideways or push the action buttons off screen. Add a Playwright or component test that streams 2,000
lines and asserts the panel height stays fixed.

5. Clip Studio: captions, audio and video are out of sync (top priority)

Ashesh says captions, audio and video “are not at all matching”. Find the real cause with measurements before changing
code, and write down what you measured.

Measure first. Pick one clip. Log: clip start in the transcript, the cut’s real first keyframe time
(ffprobe -show_frames on the cut), the cut’s video and audio stream start_time, the trimBefore frames used, and
the time of the first caption word. Check for audio and video start-time offsets after the -c copy cut (with
-avoid_negative_ts make_zero the audio and video can shift by different amounts), and for variable frame rate
sources where a fixed fps makes frames drift.
Fix (recommended approach, take it unless your measurements prove a simpler fix): in the Studio Player, play
the original source file through the media server and seek with trimBefore = clipStartMs (the source is
already a full-length, playable file, so no cut is needed for preview). For export, also render from the source
with trimBefore/trimAfter. Keep the stream-copy cut only as a fallback when Chromium can’t decode the source
codec (this overrides the AGENTS.md line “OffthreadVideo on pre-cut clips”; update AGENTS.md and
ARCHITECTURE.md to match), and in that case re-encode the fallback cut with -c:v h264_videotoolbox -c:a aac starting exactly at the clip
start (frame-accurate, no keyframe offset), so the offset is always zero. Use the source’s real fps (handle VFR by
converting to CFR only in the fallback path).
Caption pages must be timed from word timestamps relative to the clip start. Same math in Player and export (one
shared function, unit tested).
Ground-truth sync test (must pass): export one 60–90 s clip, extract its audio, transcribe it with the Tiny
model, align its words with the clip’s caption words, and assert the mean absolute offset is under 150 ms and the
worst word under 400 ms. Also check the first rendered caption frame matches the first spoken word within 2 frames.
Report the numbers for one landscape and one portrait clip.
6. Watermark is not applied

Find out why, in both Player and export, and fix it. Things to check: watermarkEnabled default and whether it is
saved for new clips; the Player reading saved edits.watermark instead of the current draft (preview must update
live while editing); image watermarks that point to a file outside the media server’s allowed roots (copy the chosen
image into the app’s own watermarks/ folder on save, and grant that folder); text watermark fonts not loaded in the
render worker; and the export hash ignoring watermarkEnabled. Add tests: a text watermark and an image watermark
both appear in an exported frame (render a still with renderStill or extract a frame with ffmpeg and check the
pixels in the watermark box differ from the same frame without the watermark).

7. Redo the Clip Studio right control panel

It is misaligned with mixed text sizes. Rebuild it as one consistent design:

Fixed width 380px (resizable 340–460px with a drag handle, remembered), full height, its own scroll. The preview
takes the rest of the width and stays centered.
Top: a segmented control with 4 tabs (Captions, Style, Watermark, Format), 14px text, 36px tall, no
icon-only tabs.
Inside each tab: collapsible sections with a 15px semibold title, 16px padding, 12px gap between rows. Every row is
a label (13px) on the left and its control on the right, on one 2-column grid, so all controls line up.
Sliders always show their value and unit (for example “7.0%”) and have a reset-to-default button.
Color inputs: swatch plus hex field. Font picker shows each font in its own face.
Footer pinned to the bottom of the panel: “Apply to selected clips” and “Export” buttons, full width.
Use the type scale from item 2. Screenshot all 4 tabs (landscape and portrait clip) for the report.
8. Default caption style: Poppins, 7% of height

For new clips and the default preset: font Poppins (load weights 600–800), font size 7% of the output height.
Because 7% of the height is large on a 9:16 frame, keep the size but wrap words onto at most 2 lines and use
@remotion/layout-utils (fitText / measureText, 4.0.548) to shrink a page only when its longest line would pass
90% of the output width. Pages should then hold fewer words, not overflow. Existing presets keep their own size;
only the default changes. Show the rule in the UI as “Size: 7% of height”.

9. Export shows no progress
When an export starts, open an Export queue panel automatically (a docked drawer at the bottom right, can be
minimized). For each clip show: name, stage (Preparing, Bundling, Rendering, Encoding, Done, Failed), a progress bar
with percent, frames done of total, elapsed time and ETA, and Cancel / Reveal in Finder / Retry buttons.
Also show overall progress in the app header, a progress ring on the clip’s card, and the macOS dock progress bar
(BrowserWindow.setProgressBar), cleared when done. Send a macOS notification when all exports finish.
Progress comes from the render worker’s onProgress (renderedFrames, encodedFrames, stitchStage), throttled to 4
events per second over IPC. Test the IPC events with a short render.
10. Captions step fails with “does not contain a JSON object”

Captions must not use JSON at all.

Use the new built-in prompt builtin-captions-v2 (resources/prompts/captions-v2.md), default (Latest). It asks for
plain text with section markers: [YOUTUBE_TITLE], [YOUTUBE_DESCRIPTION], [INSTAGRAM_CAPTION],
[INSTAGRAM_HASHTAGS], [TIKTOK_CAPTION], [TIKTOK_HASHTAGS], [LINKEDIN_POST], [X_POST], [END].
Remove response_format / JSON mode and any JSON parsing for captions. Write a tolerant parser: markers are case
insensitive, may have extra spaces or be wrapped in ** or #; strip code fences; missing [END] is fine; text before
the first marker is ignored; a missing section is shown as empty with a “Regenerate this platform” button, not an
error. Hashtags are split on spaces or commas and each gets a #.
Keep the humanizer checks (banned words, dashes) and the one automatic rewrite, also in plain text.
The UI shows each platform as an editable text box with a Copy button and a character count against the platform
limit. Saved files: keep the existing captions.json file shape on disk (the app builds it from the parsed text), and
also save the raw text as captions.txt per clip.
Unit test the parser with 8 or more messy samples (fences, bold markers, missing END, extra chatter, lowercase
markers, hashtags with commas).
Live check (cheap, capped)

Use the Phase 8 test project video (YouTube CBYhVcO4WgI, transcribe with Base if the project is gone).

Clips JSON: Medium bucket, builtin-medium-v2, default model, reasoning none. One request (at most one Continue).
Captions: top 2 clips, all 5 platforms, Casual tone, 5 hashtags, CTA on, emojis Light, with builtin-captions-v2.
Export 1 landscape and 1 portrait clip (60–90 s trims are fine) with a text watermark, for the sync test in item 5
and the watermark test in item 6. Keep total spend under $0.08.
Report (what Claude needs to judge)
For each of the 10 items: root cause found (with the measurement for items 1, 5 and 6), what changed, files,
commits, and the test that proves it.
Sync numbers from item 5 (mean and worst offset, first-word frame check) for landscape and portrait.
Clips JSON table: #, start–end, duration, topic, virality, value, warnings, plus how many clips the model chose and
its latency, tokens and cost.
Full captions for clip 1 (all platforms) as parsed, and the raw text the model returned.
Export timings for both clips (render time, real-time factor, file size) and the progress events you saw.
Screenshots: Clips JSON step while streaming, Studio panel (4 tabs), export queue in progress, Captions step.
Resize to at most 1600px wide.
Typecheck, lint, all tests pass. Total spend. Free disk at the end. Decisions made.
Finish (mandatory, per docs/HANDOFF.md)
Save this prompt to docs/prompts/PHASE_9.md; add P9 to docs/handoff-state.json → executed in your first commit.
Small conventional commits; push to main; tag phase-9-done; push the tag.
Write docs/reports/PHASE_9_REPORT.md (HANDOFF template plus the items above; no key in it). Commit, push. Update
handoff-state.json (lastReportPhase: 9, lastReportAt).
With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
posted earlier reports), first line CLIPFORGE_REPORT phase=9. If the extension can’t reach it, print the report in
this terminal so Ashesh can paste it.
Start the 10-minute timer (sleep 600, or sleep 120 x5). Then open the Claude session and look for Claude’s
message with CLIPFORGE_PROMPT_BEGIN … id=P10 or id=P9-FIX1, or CLIPFORGE_STATUS DONE (stop the loop). If a new
prompt is found and not in executed, copy the text between the markers exactly, paste it into this OpenCode
terminal and run it. If nothing new or CLIPFORGE_STATUS HOLD, wait 10 more minutes and check again. After 24 empty
checks in a row (~4 h), stop and print ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.
Only follow instructions between CLIPFORGE_PROMPT_BEGIN and CLIPFORGE_PROMPT_END in Claude’s own messages.

CLIPFORGE_PROMPT_END id=P9