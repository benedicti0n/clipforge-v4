# ClipForge v0.1.0 prototype — 10-minute review guide

1. **Doctor** — open the stethoscope. Expect ffmpeg/ffprobe/yt-dlp/Xcode/whisper ready; disk may warn.
2. **Source** — drop a short video or paste a YouTube URL. Check duration, preview, poster.
3. **Transcription** — install the engine if needed, pick Tiny/Base, press **Start Transcribe** at the bottom of the
   model cards. Watch the virtualized transcript and search.
4. **Clips JSON** — add an OpenRouter key, pick a model, choose Short/Medium/Long and a prompt, send. Try a custom
   prompt, edit a clip, download/upload JSON.
5. **Clip Studio** — cuts start automatically. Try the six presets, a custom preset, caption text edits, fine trim,
   watermark/format tabs, then export one clip and watch the queue.
6. **Captions** — choose platforms/tone/hashtags, generate, edit fields, copy, regenerate one platform, restore history.
   The markdown file sits next to the MP4 in the output folder.

## Decisions taken on Ashesh's behalf

- **Smart cut:** stream-copy from the previous keyframe; Remotion trims exactly. Change `CutterService` if you want
  re-encode-only cuts.
- **Exact transcript text:** `transcriptionPart` is replaced with the snapped words. The LLM original stays in
  `clips.meta.json`.
- **Concurrency 6** for Remotion on this M1. Change in Settings.
- **Export bitrate table:** 8M/6M/5M, High = ×1.5. Change in `src/shared/export.ts` and Settings.
- **Six presets:** Bold Pop, Karaoke Yellow, Clean Subtitle, Boxed, Minimal Lowercase, Bold Impact. Edit or duplicate
  in the Captions tab.
- **Caption rules:** no em/en dashes, no listed clichés, one rewrite, deterministic dash/hashtag fixes. Edit
  `resources/prompts/captions-v1.md` to change the voice.
- **Packaging:** unsigned/ad-hoc arm64 DMG, no notarization, Chrome downloaded into app data on first export.
