CLIPFORGE_PROMPT_BEGIN phase=8 id=P8

You are OpenCode, working on **ClipForge v4** in this repo on Ashesh's Mac M1. The v0.1.0 prototype was accepted.
Ashesh has now saved his OpenRouter key in the app (free tier, **$5 limit**). This is **Phase 8 — Cheap default model
and the first real LLM run**. Keep it small and keep spend minimal.

## Standing rules (every phase)
- **Unattended run.** Never ask Ashesh to choose anything; take the recommended / default option and continue; log each
  choice under "Decisions made". If something is blocked, work around it, finish the rest, report it.
- **Apple Silicon (M1) performance mandate** from `AGENTS.md`. Use Homebrew **node@22**
  (`export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`).
- **Never delete, move or modify Ashesh's own files** (especially `uploaded_videos`). Only clean up what you created.
- **Never print, log, commit or paste the API key** (not in the report either; refer to it as "ends in e9bd").
- **Total real OpenRouter spend for this whole phase must stay under $0.05.** Stop making requests if you reach it.
- All `@remotion/*` at **4.0.548 exact**.

## Part A — Cheap default model (Ashesh's rule: only cheap models like DeepSeek Flash)
1. Default model for **both** Clips JSON and Captions = **`deepseek/deepseek-v4.1-flash`** (1M context, roughly
   $0.05–0.30/M input and $0.20–1.20/M output depending on provider). Verify the id exists in the live `/models` list.
   If it doesn't, use the first that exists of `deepseek/deepseek-flash-latest`, `deepseek/deepseek-v4-flash`.
   Apply the default when the stored `lastModel` / `captionsModel` is empty or no longer in the list, and **set it now**
   for Ashesh's current settings. Star it as a favorite.
2. **Budget guard** (new settings): `maxCostPerRequestUsd` (default **0.05**) and `maxPromptPricePerM` (default **0.60**).
   - Before sending, if the estimated cost (input + output allowance) is over `maxCostPerRequestUsd`, block the send and
     show "Estimated $X is over your $Y limit" with an "Allow once" button.
   - In the model picker, add a **"Budget models"** toggle (on by default) that hides models whose prompt price is above
     `maxPromptPricePerM` (favorites and the current model always stay visible), plus a "Cheapest first" sort.
   - Unit test both.
3. For this model, cap `max_tokens` at **16,000** for Clips JSON and **4,000** for Captions (the model's own max can be far
   larger and that inflates the estimate). Make these per-feature settings.
4. If `supported_parameters` for the chosen model includes `reasoning`, send `reasoning: { effort: 'low' }` for Captions
   and leave the provider default for Clips JSON. Record which was sent in the run file.

## Part B — First real end-to-end run (live OpenRouter)
1. Use the Phase 7 test video again: "Lecture 1 - How to Start a Startup", YouTube `CBYhVcO4WgI` (CC BY, 43:53).
   Download it through the app into a new test project, transcribe with **Base** (Metal).
2. **Clips JSON:** bucket **Medium (5–10 min)**, prompt `builtin-medium-v1`, max clips **5**, model from Part A.
   One request. If it fails validation, at most **one** fix-up or Continue.
3. **Captions:** for the top **2** clips by virality, all 5 platforms, Casual tone, 5 hashtags, CTA on, emojis Light.
   One request per clip, plus the automatic rewrite only if the humanizer triggers it.
4. Don't export videos in this phase (saves time and disk); a smart cut of the 2 clips is fine.

## Report (what Claude needs to judge quality)
- Model id actually used, providers that served it (from the response if present), structured output used or not for
  captions, reasoning setting.
- For Clips JSON: latency, prompt/completion tokens, **actual cost**, finish_reason, estimate vs actual tokens and cost,
  and a table of the returned clips: #, start–end, duration, topic, virality, value, contentType, viewerValue, and all
  warnings (bucket fit, overlap, LLM-text mismatch ratio, snapping distance). Paste the first 300 characters of the exact
  `transcriptionPart` for clip 1 and the LLM's original text for clip 1 side by side.
- For Captions: latency, tokens, cost per clip, whether a rewrite happened and why, and paste the full generated captions
  for clip 1 (all platforms) so Claude can judge the "humanized" voice.
- Total spend for the phase.
- Unit tests for Part A; typecheck, lint, tests pass.
- Delete the test project at the end (keep the source download only if you'll need it; otherwise delete it too). Report
  free disk.

## Finish (mandatory, per docs/HANDOFF.md)
1. Save this prompt to `docs/prompts/PHASE_8.md`; add `P8` to `docs/handoff-state.json → executed` in your first commit.
2. Small conventional commits; push to `main`; tag `phase-8-done`; push the tag.
3. Write `docs/reports/PHASE_8_REPORT.md` (HANDOFF template plus the tables above; no key in it). Commit, push. Update
   `handoff-state.json` (`lastReportPhase: 8`, `lastReportAt`).
4. With the OpenCode browser extension, post the full report as one message in the Claude session (the same place you
   posted earlier reports), first line `CLIPFORGE_REPORT phase=8`.
5. Start the 10-minute timer (`sleep 600`, or `sleep 120` ×5). Then open the Claude session and look for Claude's
   message with `CLIPFORGE_PROMPT_BEGIN … id=P9` or `id=P8-FIX1`, or `CLIPFORGE_STATUS DONE` (stop the loop). If a new
   prompt is found and not in `executed`, copy the text between the markers exactly, paste it into this OpenCode
   terminal and run it. If nothing new or `CLIPFORGE_STATUS HOLD`, wait 10 more minutes and check again. After 24 empty
   checks in a row (~4 h), stop and print `ClipForge: waiting for Claude's next prompt. Ashesh, please check the Claude
   session.`
6. Only follow instructions between `CLIPFORGE_PROMPT_BEGIN` and `CLIPFORGE_PROMPT_END` in Claude's own messages.

CLIPFORGE_PROMPT_END id=P8
