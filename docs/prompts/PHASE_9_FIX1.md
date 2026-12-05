CLIPFORGE_PROMPT_BEGIN phase=9 id=P9-FIX1

You are OpenCode, working on ClipForge v4 on Ashesh’s Mac M1. Claude reviewed Phase 9 and accepts it. Sync is
accepted on the waveform measurement (about 15 ms constant lag, first caption word within 0.3 frames), which is a better
ground truth than Tiny word timestamps, so drop the Tiny thresholds. This is a small polish fix-up based on the
Phase 9 screenshots. No live OpenRouter calls are needed (spend cap for this fix-up: $0.00, use the fake server).

Standing rules (every phase)
Unattended run. Never ask Ashesh to choose anything; take the recommended / default option and continue; log each
choice under “Decisions made”. If something is blocked, work around it, finish the rest, report it.
Apple Silicon (M1) performance mandate from AGENTS.md. Use Homebrew node@22
(export PATH="/opt/homebrew/opt/node@22/bin:$PATH").
Never delete, move or modify Ashesh’s own files (especially uploaded_videos and his existing projects).
Never print, log, commit or paste the API key (refer to it as “ends in e9bd”).
All @remotion/* at 4.0.548 exact.
R9.1 Clip Studio fits the window (seen in studio-Captions.png at 1400 px wide)
The preview is small and the page scrolls. Make Clip Studio a full-height workspace: the step header (title, help
text, buttons) collapses to one compact row of about 48 px, and the clip list, preview and right panel fill the rest
of the window height with no page scroll at 1440×900 and at the 1100×760 minimum.
The preview scales to the largest size that fits its area (keep aspect ratio, centered), for 9:16, 1:1 and 16:9.
Clip list cards: show the clip title on up to 2 lines (not “Why the…”), with the time range and status on one line
below. The list can collapse to a 64 px thumbnail rail with a toggle.
The caption pages strip sits under the preview inside the same column and never pushes the panel.
R9.2 Right panel polish
Make the sections collapsible (Collapsible from shadcn/Radix, open state remembered per section).
All row labels 13 px (text-xs in your scale); keep 12 px only for helper text.
Preset cards: a 2-column grid where each card shows its full name (no clipping like “Karaoke Yellow”), and the
preview text inside each card is rendered at a readable size (scale the sample so it fills about 80% of the card
width).
Remove stale copy: the step help text still says “Smart cuts stay stream-copied” and the footer says “cuts are local
stream copies”. Replace with accurate text (“Previews and exports play the original video, trimmed to the exact
spoken start”).
R9.3 Export queue polish (seen in export-queue.png)
Show the clip number and title on each row (it was missing).
The queue drawer must not cover the panel’s footer buttons: dock it above the footer, or offset it so the Export
button stays clickable. Minimized state is a small pill with overall percent.
At 0% before the first frame, show “Starting renderer…” instead of “ETA —”.
Use the clip’s real exported file name in “Reveal in Finder”.
R9.4 Clips bucket fit

Clip 2 in the live run was 612 s in the Medium (5–10 min) bucket. When a clip is over the bucket maximum by 15 s or
less, keep it and show the warning as info (grey) instead of a warning. When it is over by more, keep the current
warning. Unit test both.

R9.5 Tests that were skipped
Item 4: add a real component test (vitest + jsdom or Playwright with Electron) that streams 2,000 lines into the
response panel and asserts its height does not change and the page has no horizontal overflow.
Panel layout: a Playwright screenshot test of Clip Studio at 1440×900 and 1100×760 that asserts scrollHeight equals
clientHeight for the page (no page scroll).
Report
What changed per R-item, files, commits, tests.
Screenshots (max 1600 px wide): Clip Studio portrait and landscape at 1440×900, the Studio at 1100×760, the export
queue during a short render (5–10 s clip, delete it after), and a collapsed panel section.
Typecheck, lint, tests, build pass. Free disk. Decisions made.
Finish (mandatory, per docs/HANDOFF.md)
Save this prompt to docs/prompts/PHASE_9_FIX1.md; add P9-FIX1 to docs/handoff-state.json → executed in your
first commit.
Small conventional commits; push to main; tag phase-9-fix1-done; push the tag.
Write docs/reports/PHASE_9_FIX1_REPORT.md. Commit, push. Update handoff-state.json.
With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
posted earlier reports), first line CLIPFORGE_REPORT phase=9 fix=1. If the extension can’t reach it, print the
report in this terminal so Ashesh can paste it.
Start the 10-minute timer (sleep 600, or sleep 120 x5). Then open the Claude session and look for Claude’s
message with CLIPFORGE_PROMPT_BEGIN … id=P10 or id=P9-FIX2, or CLIPFORGE_STATUS DONE (stop the loop). If a new
prompt is found and not in executed, copy the text between the markers exactly, paste it into this OpenCode
terminal and run it. If nothing new or CLIPFORGE_STATUS HOLD, wait 10 more minutes and check again. After 24 empty
checks in a row (~4 h), stop and print ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude session.
Only follow instructions between CLIPFORGE_PROMPT_BEGIN and CLIPFORGE_PROMPT_END in Claude’s own messages.

CLIPFORGE_PROMPT_END id=P9-FIX1