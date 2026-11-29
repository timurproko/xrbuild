# Design

## Context

See proposal.md for motivation. The app uses static Debug card markup, a dynamically generated dropdown inside Develop controls, browser-local per-app preferences, and the embedded Debug module's card client. None currently hides the whole card. Render updates also arrive with live status events.

## Goals / Non-Goals

**Goals:** Keep one stable header selector and a persistent card for supported apps when Debug is available, with explicit off states and no accidental cross-app subscription. Hide the entire Debug block while unavailable.

**Non-Goals:** No native or overlay changes, no new profile format, no change to disabled-plugin discovery or unsupported headset debug capabilities.

## Decisions

- Move the existing selector into a right-aligned header slot instead of introducing another setting. Preserve the preference key and existing resolution helper.
- Update selector markup only when its app/options/value change. Frequent status renders must not close an open dropdown or accumulate change listeners.
- Keep the outer card for supported apps with available Debug, even with None. Hide the entire Debug block while loading, unavailable or unsupported; keep independent run warnings and errors visible without the Debug heading. Keep only the accessible dropdown in the header, without an Open Debug link or visible Profile label. The app menu still opens the Debug page.
- Use the selected app for both the header and cards; connect only if its id matches the managed running app. Dispose cards and disconnect when None/unavailable.
- Remove source-group subtitles from the shared widget header renderer, not topic declarations, so library grouping remains intact on the Debug page and all card consumers use the cleaner headers.
- Retain existing launch and package resolution. The header changes the page immediately, not the already frozen in-app overlay.

## Risks / Trade-offs

- [Live status replaces focused controls] → Render the dropdown only when its markup changes and bind its listener outside the Develop card lifecycle.
- [Another app's data leaks into the selected app card] → Gate the channel connection by matching project ids and cover selection switching in browser tests.
- [Permanent card implies debug is active with None] → Explicit off copy and no topic connection or mounted cards.

## Migration Plan

No storage migration. Existing per-app values continue to work. Reverting the UI changes restores the old placement without changing saved data.
