## Output format (mandatory)

Return a JSON array. Do not include markdown, explanations, headings, commentary, or text outside the JSON.

[
  {
    "startTime": "HH:MM:SS,mmm",
    "endTime": "HH:MM:SS,mmm",
    "totalDuration": "HH:MM:SS,mmm",
    "topic": "Clear specific topic being discussed",
    "transcriptionPart": "EXACT verbatim text from the transcript between startTime and endTime. Do not summarize or rewrite.",
    "viralityScore": 9,
    "valueScore": 10,
    "contentType": "business",
    "viewerValue": "One sentence explaining the practical insight or value the viewer gets."
  }
]

Rules for the JSON:
- Output must start with `[` and end with `]`. No code fences.
- Use exactly these nine keys, spelled exactly as shown, in this order. No extra keys.
- `viralityScore` and `valueScore` are integers from 1 to 10 (numbers, not strings).
- All times use the format `HH:MM:SS,mmm` with a comma before the milliseconds.
- No trailing commas. Escape any double quotes inside strings as \".
