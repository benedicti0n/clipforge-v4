CLIPFORGE_REPORT phase=9 fix=1

## Summary

Phase 9 is accepted; this fix-up is the polish pass Claude requested after reviewing the Phase 9 screenshots. No live
OpenRouter calls were made (spend **$0.00**). Clip Studio is now a full-height workspace with a compact header, a
preview that scales to its area, 2-line clip titles, a 64 px thumbnail rail, and no page scroll at 1440×900 or
1100×760. The right panel has real collapsible sections with remembered open state, 13 px row labels, readable preset
cards and accurate source-based copy. The export queue sits above the footer, shows the clip number/title, starts with
“Starting renderer…”, and minimizes to a percent pill. The medium-bucket 15 s grace is info-grey. A jsdom component
test streams 2,000 lines through the response panel, and a Playwright test measures the Studio layout and captures the
requested screenshots.

## R9.1 — Clip Studio fits the window

- The step header is now one **48 px** row: Step 04 badge, “Shape every clip”, Done/Cutting state, clip/fps summary,
  Output folder, Export all, Export clip and Captions. The old title/help paragraph is gone.
- The Studio grid is `min-h-0 flex-1` with the clip list, preview and right panel filling the remaining height. The page
  itself has no vertical or horizontal scroll.
- Measured with Playwright:
  - **1440×900**: `scrollWidth 1440 = clientWidth 1440`, `scrollHeight 810 = clientHeight 810`.
  - **1100×760**: `scrollWidth 1100 = clientWidth 1100`, `scrollHeight 760 = clientHeight 760`.
- The preview uses the largest size that fits its area (`width: min(100%, calc((100vh - 360px) * ratio))`), keeps its
  aspect ratio and is centered for 9:16, 1:1 and 16:9.
- Clip cards show the title on up to 2 lines and one line with time range, cut state, V/Val scores and exported state.
- The clip list collapses to a **64 px** thumbnail rail with a panel-left toggle.
- The caption page strip stays under the preview inside the same column; the right panel is a separate grid column, so
  the strip cannot push it.

**Files:** `src/renderer/src/App.tsx` (Studio gets `overflow-hidden` + `h-full`), `StudioStep.tsx`.

**Screenshots:** `docs/reports/phase-9/studio-1440.png`, `studio-1100.png`.

## R9.2 — Right panel polish

- Added `@radix-ui/react-collapsible@1.2.2`, a shadcn-style `Collapsible` wrapper and `StudioSection`. Each tab is now
  a collapsible section (Caption style, Trim and timing, Watermark, Format). Open/closed state is stored per section in
  localStorage (`clipforge.studio.section.<id>`).
- `FieldLabel` in CaptionPanel and WatermarkPanel is now `text-xs` (13 px); 12 px remains for helper text.
- Preset cards are a 2-column grid, names use `line-clamp-2` instead of truncation, and the mini preview renders at
  `fontScale: 2.2` so “Make every word count” fills about 80% of the card width.
- Replaced the stale copy: the Studio header/help now says “Previews and exports play the original video, trimmed to
  the exact spoken start”, and the footer says “previews and exports use the original source”.

**Files:** `components/ui/collapsible.tsx` (new), `steps/studio/StudioSection.tsx` (new), `StudioStep.tsx`,
`CaptionPanel.tsx`, `WatermarkPanel.tsx`, `remotion/CaptionPreview.tsx`, `remotion/captions/CaptionPageView.tsx`.

**Screenshot:** `docs/reports/phase-9/studio-collapsed.png` (Caption style closed, footer still visible).

## R9.3 — Export queue polish

- Every queue row shows `NN · clip title` (the running row in the screenshot shows “01 · Export queue short test”).
- The drawer is offset to `bottom-28` (112 px) so the panel footer’s **Export** button stays fully visible and clickable.
- Minimized state is a small pill: `Export NN%` with a spinner, and clicking it expands the drawer.
- At 0% before the first frame the row shows **“Starting renderer…”** instead of “ETA —”.
- Reveal in Finder still uses the manifest’s real exported file path (`openExport(clipId, true)`).
- Status events without an existing queue item (jobs started directly through the API, not the UI) no longer create
  orphan rows.

**Files:** `StudioStep.tsx`, `stores/app-store.ts`.

**Screenshot:** `docs/reports/phase-9/export-queue-fix.png` (running 10 s test clip, queue above the footer, title and
“Starting renderer…” visible; the test project/output were deleted afterward).

## R9.4 — Clips bucket fit

- For the Medium bucket, a clip over 600 s by **15 s or less** now gets `Info: Duration 612s is 12s over the medium
  maximum; kept.` The table warning icon renders grey for info-only rows.
- More than 15 s over keeps the existing warning (`Duration 620s is outside the medium bucket (5–10 min).`).
- Unit tests cover both 612 s and 620 s in `tests/clips-validate.test.ts`.

**Files:** `src/shared/clips/validate.ts`, `ClipsResponse.tsx`.

## R9.5 — Tests that were skipped

- **Streaming panel component test:** `tests/streaming-panel-component.test.tsx` runs under jsdom, renders
  `StreamingRawPanel` with **2,000 lines**, asserts the panel keeps `h-[40vh] min-h-[240px] max-h-[520px]`,
  the scroll body is `overflow-y-auto` / `overflow-x-hidden`, the 2,000th line is present, and the document has no
  horizontal overflow. The panel was extracted to `src/renderer/src/components/streaming-raw-panel.tsx`.
- **Playwright layout test:** `scripts/playwright-layout.mjs` (run with `npm run test:layout`) connects Playwright to
  the running Electron app over CDP, clicks Clip Studio, resizes to 1440×900 and 1100×760, asserts
  `scrollHeight === clientHeight` and `scrollWidth === clientWidth` at both sizes, and saves `studio-1440.png` and
  `studio-1100.png`. It also captures `studio-collapsed.png`.
- `playwright-core@1.65.2` and `jsdom@31.0.1` / `@testing-library/react@16.3.3` are dev dependencies; no browser
  download was needed.

## Verification

- `npm run typecheck` pass · `npm run lint` pass · `npm test` **299 passed / 44 files** · `npm run build` pass.
- `npm run test:layout` pass: 1440×900 and 1100×760 both report no page scroll and no horizontal overflow.
- Screenshots are ≤1600 px wide and stored in `docs/reports/phase-9/`.
- Test project, source, cut, export and 10 s queue clip were deleted. Free disk: **12 GiB**.
- No OpenRouter requests in this fix-up; key usage is unchanged at **$0.069008709** (Phase 9 total delta from the
  Phase 8 baseline **$0.029117389**).

## Commits

| Hash | Message |
|---|---|
| `dbcdcee` | chore: save Phase 9 fix-up prompt and mark P9-FIX1 executed |
| `47add49` | feat(studio): full-height workspace, collapsible panel and queue polish (R9.1–R9.5) |

Tag: `phase-9-fix1-done` → this report commit.

## Decisions made

- **Playwright without a browser download:** the layout test uses `playwright-core` and connects to the running dev
  app over CDP. This measures the real Electron window and produces real screenshots without adding Playwright's
  Chromium download.
- **Collapsible sections:** one `StudioSection` per tab (rather than every inner group) gives real Radix Collapsible
  behavior and remembered state with a small, low-risk change.
- **Clip rail:** 64 px thumbnail rail, toggled by the panel-left icon; the expanded width stays 220 px.
- **Queue placement:** `bottom-28` (112 px) keeps the panel footer’s Export button clickable; minimized state is a
  pill rather than a header-only card.
- **Info warnings:** `Info:` prefix + grey icon for the 15 s grace; all other warnings keep the amber icon.

## Questions for Claude

- None blocking. The only intentional shortcut is the CDP-connected Playwright test instead of launching Electron
  inside Playwright; it asserts the same layout invariants and captures the same screenshots.
