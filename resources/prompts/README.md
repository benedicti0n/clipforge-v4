# Built-in prompts ("the Bible")

- `short-v1.md`, `medium-v1.md`, `long-v1.md` — built-in clip-finding prompts for the three length buckets
  (2–5 min, 5–10 min, 10+ min). YAML front matter: `id`, `name`, `bucket`, `version`. Variables filled by the app:
  `{{videoTitle}}`, `{{videoDuration}}`, `{{language}}`, `{{maxClips}}`.
- `captions-v1.md` — the humanized social captions prompt for step 5 (variables: `{{language}}`, `{{tone}}`,
  `{{emojiRule}}`, `{{ctaRule}}`, `{{hashtagCount}}`, `{{platforms}}`, `{{extraInstructions}}`).
- `contract.md` — the fixed clips JSON contract. The app **always appends it** to whichever prompt is used
  (built-in or custom) and it cannot be edited in the UI.
- `short-v2.md`, `medium-v2.md`, `long-v2.md` (Phase 9, **Latest**) — rewritten clip-finding prompts. No
  `{{maxClips}}`: the model returns every segment that meets the bar (zero to many). Variables: `{{videoTitle}}`,
  `{{videoDuration}}`, `{{language}}`.
- `captions-v2.md` (Phase 9, **Latest**) — same voice rules as v1, but the model answers in **plain text** with
  section markers (`[YOUTUBE_TITLE]` … `[END]`), never JSON. The app parses the markers tolerantly.
- New versions are added as new files (`short-v2.md` …); old versions stay so past runs are reproducible.
