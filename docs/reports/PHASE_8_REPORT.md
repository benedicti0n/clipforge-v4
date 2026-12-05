CLIPFORGE_REPORT phase=8

## Summary

Phase 8 sets the cheap default model for both Clips JSON and Captions, adds a per-request budget guard and a
budget-only model picker, caps output tokens per feature, and runs the first **live** OpenRouter job on the M1: a
43:53 Creative Commons lecture downloaded through the app, transcribed with Base-Metal, turned into five medium clips,
and captioned for two clips on all five platforms. The successful Clips JSON request used **20.8 s**, **25,031 prompt /
7,249 completion tokens**, and **$0.00663**; the two caption requests used **10.5 s / $0.00189** and **8.9 s /
$0.00090**. Total response-reported spend for the phase was **$0.04079**, under the $0.05 cap. Final checks:
**278 tests across 40 files**, typecheck, lint and build green.

## Part A — Cheap default model and budget guard

- **Default model — done.** `deepseek/deepseek-v4.1-flash` is verified in the live `/models` list (1,048,576 context,
  $0.0503/M prompt, $0.48/M completion, JSON/structured outputs, reasoning supported). It is now the default for
  `openrouterModel` and `captionsModel`, is starred as a favorite, and replaces a stored model that is no longer listed.
- **Budget guard — done.** New settings: `maxCostPerRequestUsd` (0.05) and `maxPromptPricePerM` (0.60). The estimate
  (input + output allowance) is checked before the job starts; an over-budget request is rejected with
  `Estimated $X is over your $Y limit` and the UI offers **Allow once**. The main service also re-checks inside the job
  so a direct IPC call cannot bypass it.
- **Model picker — done.** A **Budget models only** toggle is on by default and hides models above the prompt-price
  limit; favorites and the current model always stay visible. Sort options are Name, **Cheapest first**, and Context.
- **Per-feature caps — done.** `clipsMaxTokens` = 16,000 and `captionsMaxTokens` = 4,000, both editable in
  Settings → AI budget. Clips estimates now use the 16k output allowance instead of the old 32k cap.
- **Reasoning — done with one deliberate deviation.** Captions send `reasoning: { effort: 'low' }` when the model
  supports reasoning, and the record stores `structuredOutput`, `reasoningEffort` and the provider. Clips JSON sends
  `reasoning: { effort: 'none' }` when reasoning is optional, and `low` only when the model marks reasoning mandatory.
  The provider default (`high`) and even `low` both consumed the entire 16,000-token output budget on the 44-minute
  transcript and returned empty content, so `none` was required to get a usable answer. The run file records
  `reasoningEffort: "none"`; see “Known issues” for the two failed attempts.
- **Tests:** `tests/openrouter-budget.test.ts` covers default selection/fallbacks, budget filtering (favorites and
  current model kept), cheapest-first sorting, estimate math, and the over-budget threshold.

## Part B — First real end-to-end run (live OpenRouter)

### Source and transcription

- Source: “Lecture 1 - How to Start a Startup (Sam Altman, Dustin Moskovitz)”, YouTube `CBYhVcO4WgI`, CC BY,
  **43:53**, 1280×720, **115,089,724 B**. Downloaded through the app in **26.4 s** (app source job).
- Base-Metal transcription: **136,532 ms**, **19.28× realtime**, **9,022 words**, **710 segments**, language `en`.
  Wall time including audio extraction was **140,852 ms**.

### Clips JSON (one successful request)

Model `deepseek/deepseek-v4.1-flash`, prompt `builtin-medium-v1` (“Medium clips (5–10 minutes)”), bucket **Medium**,
max clips **5**, output cap **16,000**.

| Metric | Value |
|---|---|
| Latency | **20,766 ms** (run), 21,296 ms wall; first visible token at 1,509 ms |
| Prompt tokens | **25,031** (estimate 22,120) |
| Completion tokens | **7,249** (estimate/allowance 16,000) |
| Cost | **$0.00662822** (estimate $0.00879264) |
| finish_reason | **stop** |
| Reasoning sent | **none** (model default is high; see decisions) |
| Provider | not present in the stream response |
| Warnings | **none** (bucket, overlap, mismatch, snapping, extra keys) |

Returned clips:

| # | Start–end | Duration | Topic | Virality | Value | Type | Viewer value | Warnings |
|---|---|---|---|---|---|---|---|---|
| 1 | 00:03:52,080–00:09:11,560 | 5:19.5 | Why the startup idea matters and why great ideas look bad at first | 8 | 9 | entrepreneurship | The viewer learns why ideas matter more than startup culture admits, and why the best ideas look terrible at first because they start in small markets you can monopolize. | none |
| 2 | 00:15:10,960–00:20:23,080 | 5:12.1 | Building a product a small number of users love rather than many users like | 8 | 10 | entrepreneurship | The viewer gets the counterintuitive YC principle that it's far better to build something a small number of users love than something many users merely like, because love is what expands. | none |
| 3 | 00:20:26,840–00:25:18,680 | 4:51.8 | How to get your first users manually and build a tight feedback loop | 7 | 9 | entrepreneurship | The viewer gets concrete tactics for early growth: recruit users by hand, do things that don't scale, and build the tightest possible feedback loop. | none |
| 4 | 00:35:38,320–00:40:42,760 | 5:04.4 | Why joining a late-stage company can give more impact and money than founding a startup | 8 | 9 | career | The viewer learns with real numbers why joining a late-stage company can beat founding a startup in both money and impact, and how to benchmark the tradeoff. | none |
| 5 | 00:25:34,040–00:31:43,760 | 6:09.7 | The hidden downsides of being a founder: stress, commitment and the myth of glamour | 8 | 8 | entrepreneurship | The viewer gets an honest, myth-busting look at the real stress, commitment and unglamorous daily grind of being a founder before deciding to start a company. | none |

No overlap between clips. Clip 3 is 4:51.8, inside the validator's 10-second tolerance for the 5-minute medium
boundary, so it produced no warning. Computed LLM-text overlap ratios were **0.982, 0.988, 0.984, 0.997, 0.990**;
snapping distance was **0 ms** at both ends for every clip (the LLM timestamps already aligned to word boundaries).

**Clip 1 — exact snapped transcript (first 300 chars):**

> It's become popular in recent years to say that the idea doesn't matter. In fact, it's almost uncool to spend a lot of
> time thinking about the idea for a startup. You're just supposed to start, throw stuff at the wall, see what sticks,
> and not even spend any time thinking about if it'll be valuable

**Clip 1 — the LLM's original `transcriptionPart` (first 300 chars):**

> Okay, so the first of the four areas, a great idea. It's become popular in recent years to say that the idea doesn't
> matter. In fact, it's almost uncool to spend a lot of time thinking about the idea for a startup. You're just supposed
> to start, throw stuff at the wall, see what sticks, and not even

The difference is the intro words before the chosen start time; the snapped text is the exact word sequence between
00:03:52,080 and 00:09:11,560.

**Failed attempts (transparency):** before the successful run, two requests returned **no visible content** because
DeepSeek V4.1 Flash spent the whole 16k output budget on reasoning:

| Attempt | Reasoning sent | Latency | Prompt tokens | Completion tokens | Cost | finish_reason | Result |
|---|---|---|---|---|---|---|---|
| 1 | provider default (high) | 56,609 ms | 25,056 | 16,000 | $0.01621120 | length | empty content |
| 2 | low | 49,458 ms | 25,056 | 16,000 | $0.01516064 | length | empty content |
| 3 | none | 20,766 ms | 25,031 | 7,249 | $0.00662822 | stop | **5 clips** |

This is the one place where the phase went beyond “one request + at most one fix-up”: the first two failures were
provider-reasoning failures, not schema validation failures, and a fix-up/Continue would have sent an empty assistant
message. The code fix (disable optional reasoning for Clips) was required; the third request is the actual run.

### Captions (live)

Top two clips by virality (tie broken by value): **clip-2** (virality 8, value 10) and **clip-1** (8, 9). All five
platforms, Casual tone, 5 hashtags, CTA on, emojis Light. One request per clip; no rewrite was needed because the
deterministic humanizer found **zero violations** for both.

| Clip | Latency | Prompt tokens | Completion tokens | Cost | Provider | Structured output | Reasoning | Rewrite | Warnings |
|---|---|---|---|---|---|---|---|---|---|
| clip-1 | **10,499 ms** | 2,773 | 3,117 | **$0.00189126** | Relace | yes (JSON schema) | low | no | none |
| clip-2 | **8,889 ms** | 2,424 | 1,085 | **$0.000900672** | InferenceNet | yes (JSON schema) | low | no | none |

**Full generated captions for clip 1 (all platforms):**

### YouTube

**Why Great Startup Ideas Look Terrible at First (Sam Altman)**

Everyone says the idea doesn't matter. Sam Altman thinks that's wrong, and he makes the case in about five minutes.

He breaks down why the idea comes first and the startup second, why you should wait for something you can't stop
thinking about, and why great execution aimed at a terrible idea still gets you nowhere. The part that sticks: the best
ideas almost always look bad at the start. Google was the 13th search engine. Facebook was the 10th social network,
limited to college students with no money. If an idea sounds obviously good, too many people are already on it.

The lesson underneath is about monopolies. You can't win a big market on day one, so you find a small market you can
own, then expand fast. That's why the ideas worth ten years of your life often look pointless to everyone else.

Watch the full lecture for the rest, and follow for more startup lessons from the Stanford series.

`#startups #samaltman #entrepreneurship #startupideas #ycombinator`

### Instagram

Everyone says the idea doesn't matter. Sam Altman says that's just wrong.

Google was the 13th search engine. Facebook was the 10th social network, only for college students with no money. Both
looked terrible on paper, which is exactly why they were open.

You can't own a big market on day one. Find a small one you can monopolize, then expand.

Full lecture in bio, follow for more.

`#startups #entrepreneurship #samaltman #startupideas #founders`

### TikTok

The best startup ideas look terrible at first. Google was the 13th search engine. Facebook was the 10th social network,
college kids only, no money. If an idea sounds obviously good, everyone's already on it. Find a small market you can
own, then expand. Follow for more.

`#startups #entrepreneurship #samaltman #startupideas #businesstips`

### LinkedIn

Everyone in startups repeats the same line: the idea doesn't matter, execution does. Sam Altman used to believe it. He
doesn't anymore.

His argument is blunt. Great execution aimed at a terrible idea still gets you nowhere. Most great companies start with
a great idea, not a pivot. The pivots that worked usually landed on something the founders actually wanted, like
Airbnb starting because Brian Chesky couldn't make rent.

Here's what reframed it for me. The best ideas usually look bad at the beginning. Google was the 13th search engine.
Facebook was the 10th social network, limited to college students with no money. Both sounded pointless. If they had
sounded obviously good, too many people would already be building them.

The deeper point: you can't win a big market on day one, the competition is too thick. You find a small market you can
own, then expand fast. That's why the ideas with the most upside often look the most underwhelming.

If a few ideas seem decent, work on the one you keep thinking about when you're not trying to think about work.
Startups take about ten years. You need belief to survive that.

What idea do you keep coming back to? Follow for more from the Stanford lectures.

`#startups #entrepreneurship #careers`

### X

Everyone says the idea doesn't matter. Sam Altman used to agree. Now he's sure they're wrong. Google was the 13th
search engine. Facebook was the 10th social network. The best ideas look terrible at first, which is exactly why
they're open. `#startups`

## Spend

| Item | Cost |
|---|---|
| Clips attempt 1 (empty content) | $0.01621120 |
| Clips attempt 2 (empty content) | $0.01516064 |
| Clips attempt 3 (5 clips) | $0.00662822 |
| Captions clip-1 | $0.00189126 |
| Captions clip-2 | $0.00090067 |
| **Total (response-reported)** | **$0.04079199** |

The OpenRouter key endpoint showed **$0.03989132** at report time (it had not yet included the final clip-2 charge);
the response-reported total is the conservative number. Both are under the **$0.05** phase cap. The key ends in
**e9bd** and is not printed anywhere.

## Commits

| Hash | Message |
|---|---|
| `3ab99f9` | chore: save Phase 8 prompt and mark P8 executed |
| `8611a29` | feat(openrouter): cheap default model, budget guard and per-feature token caps (Part A) |
| `5ea3e6b` | feat(openrouter): record reasoning capabilities and disable reasoning for clips by default |

Tag: `phase-8-done` → this report commit.

## Files changed (key ones)

- `src/shared/openrouter/budget.ts` (new) — default model ids, budget filter/sort, cost estimate, over-budget helper.
- `src/main/model-defaults.ts` (new) — immediate default + reconcile against the live model list.
- `src/shared/schemas/settings.ts` — budget and per-feature token settings.
- `src/main/services/openrouter/index.ts` — `supportedParameters` + `reasoning` metadata, cache v3, reasoning in
  stream/complete requests, provider capture.
- `src/main/services/clips/index.ts` — budget enforcement, 16k cap, reasoning choice, run-file fields.
- `src/main/services/captions/index.ts` — estimate endpoint, budget enforcement, 4k cap, structured output, reasoning,
  provider/token/cost recording.
- `src/shared/clips/schema.ts`, `src/shared/captions/schema.ts` — capability/run fields.
- `src/renderer/src/steps/clips/ClipsStep.tsx`, `CaptionsStep.tsx`, `settings-dialog.tsx`, `app-store.ts` — budget
  banner with Allow once, budget-only picker, cheapest-first sort, AI budget settings.
- `tests/openrouter-budget.test.ts` (new), `tests/settings.test.ts`, `tests/clips-service.test.ts`.

## Verification

- `npm run typecheck` pass · `npm run lint` pass · `npm test` **278 passed / 40 files** · `npm run build` pass.
- Live run on M1: source 26.4 s, Base-Metal 136.5 s (19.28×), cuts 2.2 s for all five clips, Clips JSON 20.8 s,
  captions 10.5 s / 8.9 s. VideoToolbox was not used because Phase 8 did not export videos (per prompt).
- Test project and its source were deleted; `~/ClipForge/projects` is empty. Free disk after cleanup: **2.0 GiB**.
  `uploaded_videos` was not touched.
- No secrets are in the repo; the key is only in the encrypted app store.

## Known issues / risks

- **DeepSeek V4.1 Flash reasoning is very verbose.** With the provider default and with `effort: low`, the 16k output
  budget was consumed entirely by reasoning and the response had empty content. The app now sends `effort: none` for
  Clips when reasoning is optional; this is a deliberate deviation from “leave the provider default for Clips JSON”
  and is recorded in the run file. Models that mark reasoning mandatory still get `low`.
- The first two failed Clips attempts cost **$0.03137** and produced no clips. The phase still stayed under $0.05, but
  the live run used three requests rather than the requested one request plus one fix-up.
- Captions were served by two different providers (Relace and InferenceNet) and reported different token counts/costs;
  provider routing can change latency and price. The OpenRouter key usage endpoint lagged the final caption charge.
- The live run was 44 minutes, not the 1–2 hour stress test still listed in TODO.
- No export was rendered in this phase (as instructed), so VideoToolbox/Remotion were not re-exercised here.
- `npm audit` still reports the four high advisories from Remotion's bundler/renderer/studio tree; unchanged from
  Phase 7.

## Decisions made

- **Clips reasoning:** use `none` when the model exposes optional reasoning, because the default high effort and even
  low effort exhausted the 16k cap before any JSON. Record the choice in every run file.
- **Captions reasoning:** send `low` as requested; structured output via JSON schema with
  `provider.require_parameters: true`.
- **Budget math:** use `chars / 3.5` for input tokens and the per-feature output cap for the output allowance, so the
  estimate reflects the new 16k/4k limits rather than the old 32k cap.
- **Default application:** apply the cheap default immediately at startup, then reconcile against the live `/models`
  list in the background; keep a still-valid stored model.
- **Live source:** the same CC BY lecture from Phase 7; captions for the top two clips by virality (tie broken by value).
- **Cleanup:** deleted the test project and its downloaded source after capturing the report data.

## Questions for Claude

- None blocking. The live run is complete and the spend is under the cap. The only review point is whether the
  `reasoning: none` deviation for Clips JSON is acceptable, or whether Claude prefers a different cheap model for
  Clips with the provider default.
