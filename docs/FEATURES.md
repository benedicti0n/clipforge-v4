# ClipForge v4 — Features

Status legend: ⬜ not started · 🟨 in progress · ✅ done. IDs are referenced by ROADMAP, TODO and phase reports.

Goal: paste a long podcast or video, get back **single-topic** clips that can go viral, in three length buckets:
**short 2–5 min**, **medium 5–10 min**, **long 10+ min**, fully captioned, watermarked and exported, with human-sounding
post captions.

---

## F0 — App shell & foundations
- ✅ **F0.1** Electron + React + TS desktop app for macOS (Apple Silicon), dark v3-style UI.
- ✅ **F0.2** 5-step stepper: Source → Transcription → Clips JSON → Clip Studio → Captions. Steps unlock in order; done steps stay clickable; status badges.
- ✅ **F0.3** Projects: create, rename, open recent, delete; each project is a folder; state survives restart and resumes at the last step.
- ✅ **F0.4** Settings: workspace folder, output folder, upload mode (copy / reference), cut padding (seconds), theme.
- ✅ **F0.5** Doctor: checks ffmpeg, ffprobe, yt-dlp, Xcode CLT, whisper.cpp install, disk space; shows fix commands (e.g. `brew install ffmpeg yt-dlp`).
- ✅ **F0.6** Job system: progress, live logs drawer, cancel, error with "Copy log".
- ✅ **F0.7** Floating bottom-right buttons: open project folder, theme toggle (like v3).

## F1 — Step 1: Source
- ✅ **F1.1** Drag & drop or browse a local video (mp4, mov, mkv, webm). Max size shown (no hard 2 GB limit; warn above 4 GB).
- ✅ **F1.2** Paste a YouTube link → download best ≤1080p mp4 (video+audio merged) with yt-dlp; live progress (%, speed, ETA); cancel.
- ✅ **F1.3** Save YouTube metadata (title, channel, duration, thumbnail, URL) to the project.
- ✅ **F1.4** ffprobe the source (duration, resolution, fps, codecs); show a preview player and info card.
- ✅ **F1.5** Replace / remove the source (clears downstream steps after confirm).
- ✅ **F1.6** yt-dlp managed binary: download + "Update yt-dlp" button (YouTube breaks old versions).

## F2 — Step 2: Transcription
- ✅ **F2.1** 6 Whisper model cards: Tiny 75 MB, Base 142 MB, Small 466 MB, Medium 1.5 GB, Large-V2 2.9 GB, Large-V3 2.9 GB, with speed/accuracy hint.
- ✅ **F2.2** Download model with progress; cached on the Mac; "Cached" badge; delete button; open models folder.
- ✅ **F2.3** Select a cached model; language selector (auto + common languages).
- ✅ **F2.4** Start / Cancel transcription; progress bar; live whisper logs on the right while running.
- ✅ **F2.5** Output panel: timestamped lines `[mm:ss–mm:ss] text` (like v3), searchable, virtualized for long podcasts.
- ✅ **F2.6** Word-level timestamps saved for captions (`words.json`).
- ✅ **F2.7** Download as **TXT** and **SRT**.
- ✅ **F2.8** Upload my own SRT (replaces transcript; caption timing marked approximate).
- ✅ **F2.9** Remove cached transcript for this project.
- ✅ **F2.10** "→ Clips JSON" continue button.

## F3 — Step 3: Clips JSON (OpenRouter)
- ✅ **F3.1** OpenRouter API keys: add (named), select, delete; stored encrypted; "Test key" button.
- ✅ **F3.2** Model picker from OpenRouter's live model list: search, favorites, context length, price per 1M in/out.
- ✅ **F3.3** Prompt library ("the Bible"): built-in prompts for **short / medium / long** clips, versioned (v1, v2…); custom prompts (create, edit, duplicate, import .md/.txt, delete).
- ✅ **F3.4** The clips JSON contract is appended automatically and can't be edited away, so the format is always exact.
- ✅ **F3.5** Length bucket selector (short / medium / long) and optional "max clips" number.
- ✅ **F3.6** Token + cost estimate before sending; warning when the transcript won't fit the model context.
- ✅ **F3.7** Send → streamed response shown live in the response panel; cancel.
- ✅ **F3.8** Robust parse (fences, prose, trailing commas) + zod validation + semantic checks (§6 of ARCHITECTURE); per-clip warnings; "Retry with fix-up".
- ✅ **F3.9** Clips table: index, time range, duration, topic, virality, value, content type, viewer value, warnings; sort and filter; select / deselect; edit start/end/topic inline.
- ✅ **F3.10** Download JSON, Upload JSON (validated the same way), Remove; View Transcript side drawer.
- ✅ **F3.11** Run history: every LLM run kept with model, prompt version, tokens, cost; switch between runs.
- ✅ **F3.12** Cheap default model (`deepseek/deepseek-v4.1-flash`), budget models filter, cheapest-first sort, and a per-request cost guard with "Allow once".
- ✅ **F3.13** v2 prompts with no max-clips input; the model chooses the count, `[]` is a valid answer, and v1 stays selectable.

## F4 — Step 4: Clip Studio (Remotion)
- ✅ **F4.1** Auto-cut every selected clip from the source with ffmpeg (padding setting applied), progress per clip.
- ✅ **F4.2** Clip list sidebar with thumbnail, topic, duration, scores; click to open in the editor.
- ✅ **F4.3** Remotion `<Player>` preview with play/pause, scrub, loop, current-caption highlight.
- ✅ **F4.4** Caption presets: 6 built-in styles, one-click apply, live preview; tweak font, size, colors, position, words per line, animation; save as custom preset; set default preset.
- ✅ **F4.5** Edit caption text for a word/line (fix Whisper mistakes) without changing timing.
- ✅ **F4.6** Watermark: upload image or type text; position 9-grid, margin, size, opacity; save watermark profiles; on/off per clip.
- ✅ **F4.7** Output format: aspect 16:9 / 9:16 / 1:1 / 4:5 with crop-center or blurred-background fit; 1080p.
- ✅ **F4.8** Fine trim: nudge start/end by ±0.5 s inside the padded cut.
- ✅ **F4.9** "Apply to all clips" for preset + watermark + format.
- ✅ **F4.10** Export one / export all selected → rendered MP4s in `output/<project>/`; render queue with progress, cancel; "Open output folder".
- ✅ **F4.11** Source-based Player/export with `trimBefore` (stream-copy cut only as a codec fallback); one caption-timing path.
- ✅ **F4.12** Export queue drawer with stage, frames, elapsed/ETA, cancel/reveal/retry; header and dock progress; completion notification.
- ✅ **F4.13** 380 px resizable Studio panel with 4 tabs, pinned apply/export footer, value+reset sliders, hex colors and font previews.

## F5 — Step 5: Humanized Captions
- ✅ **F5.1** Select which clips to generate captions for (default: exported clips).
- ✅ **F5.2** Choose platforms: YouTube (title + description), Instagram, TikTok, LinkedIn, X.
- ✅ **F5.3** Tone (casual / professional / bold / educational), hashtag count, CTA on/off, optional extra instructions.
- ✅ **F5.4** Separate OpenRouter model picker; humanized prompt rules (no em dashes, no AI clichés, varied rhythm, hook first line).
- ✅ **F5.5** Results per clip per platform: editable text, character count vs platform limit, copy button, regenerate.
- ✅ **F5.6** Save to project and write `<NN>-<slug>.captions.md` next to the exported video.
- ✅ **F5.7** Per-feature output caps (Clips 16k / Captions 4k), reasoning control and provider/token/cost records.
- ✅ **F5.8** Plain-text `builtin-captions-v2` with tolerant `[SECTION]` parsing, no JSON mode, raw `captions.txt`.
- ✅ **F5.9** Default Poppins preset at 7% of output height, max 2 lines, `fitTextOnNLines` shrink at 90% width.

## F6 — Export
- ✅ **F6.1** Final Export step with one **Export all clips** button; every clip renders without re-selecting.
- ✅ **F6.2** Output layout `PROJECT/WATERMARK_PROFILE/CLIP/CLIP.mp4` plus `CLIP_caption.txt` in the same folder.
- ✅ **F6.3** Export queue, header/dock progress, completion notification, Open and Reveal in Finder.

## Later (after first prototype, Ashesh to refine)
- Transcript chunking for very long videos vs small-context models.
- Speaker diarization / active-speaker auto-reframe for 9:16.
- B-roll, emojis, sound effects, progress bar overlays.
- Batch mode (queue several videos).
