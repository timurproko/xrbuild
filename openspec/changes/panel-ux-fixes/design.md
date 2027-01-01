## Context

The status bar publishes each More row's hover text from `status-bar.js`. Rebuild's text was a fixed hint, and Restart
fell back to a fixed idle text when no reason applied. The shared tooltip enhancer shows an element's `data-tooltip`, or
its `aria-label` when that attribute is missing.

After each headset photo the panel read the Quest's log for its media sync setting. The reading turned on a Recordings
note, saved per PC with Got it, and Headset stereo photos logged it with a late re-read and a meta.com/gallery question.

## Goals / Non-Goals

Remove hover text that repeats a row's label. Keep every reason: why a row is unavailable (Update in progress, Stop the
running app first), and why a restart is needed (Panel code changed, Panel files changed, plugin services). No change to
what Rebuild or Restart do, to the Panels checkboxes, to Update at the bar's right end, or to More's own tooltip.

Remove the Recordings note and everything that served only it. No change to how a headset photo is taken, saved, pulled
or removed from the headset, or to Photos, Copy, Save and Delete.

## Decisions

- Rebuild drops its hint, and Restart's idle text is empty. The rows keep an empty `data-tooltip`, so the enhancer shows
  nothing rather than falling back to the row's `aria-label`, which would repeat the label again.
- Update keeps its idle text: it shows only at the bar's right end, not in More.
- The media sync reading goes with the note: the log parser, the headset clock read before each capture, the
  `screenshots/media-sync` and `screenshots/media-sync-note-ack` routes, the capture's `waitForMediaSync` option and the
  test's Media sync lines, summary and gallery question. Nothing else read it.
- A `media-sync-note.json` already saved beside the recordings folder is left in place and no longer read.

## Risks / Trade-offs

- A person who relied on the hover text to learn that Rebuild rebuilds everything no longer sees it; the label and the
  rebuild dialog still say what runs.
- Nothing in the panel says any more that a Quest with Sync photos and videos on keeps its own copy of a capture.
