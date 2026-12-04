# ClipForge v4 — Roadmap

Each phase ends with: green `npm run typecheck && npm run lint && npm test`, the app launching with `npm run dev`,
commits pushed to `main`, a tag `phase-N-done`, a report in `docs/reports/PHASE_N_REPORT.md`, and the report posted to the
Claude planning session (see HANDOFF.md). Claude reviews the commits and posts the next prompt (or a fix-up prompt).

| Phase | Name | Features | Exit criteria (what Claude checks) |
|---|---|---|---|
| **0** | Foundations | F0.1–F0.7 | App opens on the M1 with the 5-step shell in v3 style; projects create/open/resume; settings persist; Doctor reports real tool status; JobManager demo job streams logs & can cancel; MediaServer serves a file with range requests; `time.ts` + `srt.ts` unit tested. |
| **1** | Source | F1.1–F1.6 | Upload copies a real video and shows probe info + preview; a YouTube URL downloads with live progress and metadata; cancel works; source replace resets downstream steps. |
| **2** | Transcription | F2.1–F2.10 | whisper.cpp installs from the app; a model downloads/caches/deletes; a 5–10 min test video transcribes with live logs on Metal; SRT/TXT export; uploaded SRT works; words.json present. |
| **3** | Clips JSON | F3.1–F3.11 | Keys stored encrypted; live model list; Bible prompts for 3 buckets; streamed response; parser accepts the trailing-comma sample and rejects garbage with clear errors; clips table edit/select; upload/download JSON. |
| **4** | Clip Studio: cut + preview + captions | F4.1–F4.5, F4.8 | Selected clips auto-cut; Player previews a clip with word-synced captions; all 6 presets render correctly in preview; custom preset saves; caption text edit works. |
| **5** | Clip Studio: watermark + format + export | F4.6, F4.7, F4.9, F4.10 | Watermark image/text in preview; 9:16 crop + blur-fit; export renders MP4 to the output folder matching the preview; queue, progress, cancel. |
| **6** | Humanized Captions | F5.1–F5.6 | Captions generated per clip/platform, editable, saved to project and output folder; no em dashes in output (enforced by post-filter). |
| **7** | Prototype hardening | — | End-to-end run on a real 1–2 h podcast; perf notes (whisper speed, render speed); bug-fix pass; README with setup; handoff to Ashesh for feature refinement. |

Rough size: Phases 0–3 are medium, Phase 4 is the largest, 5–7 are medium/small.

Dependencies: 1 → 2 → 3 → 4 → 5 → 6 → 7 (strict). Phase 4 needs `words.json` from Phase 2.
