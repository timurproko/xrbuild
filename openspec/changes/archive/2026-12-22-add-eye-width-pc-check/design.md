## Context

The panel's Render tab changes Render settings during a run with `PUT /api/projects/<id>/runtime-settings` and `{ run: <start time>, rendering: { eyeWidth } }`. The panel keeps that change for the named run only and never saves it. The running page reports `{ page, shown }` eye width in the run's rendering baseline, which `GET` on the same route returns, and the host's status line carries the width and height the page draws each eye at. The header fps widgets show the status line's `pageFps` and `handsHz`, which the script already samples every second.

## Goals / Non-Goals

**Goals:** Both Eye width readings from one run in one log, with nothing switched by hand, and the person's answer about edges in the same log.

**Non-goals:** Judging shimmer or depth automatically, measuring GPU time per frame, and changing the app, panel or host.

## Decisions

- **One run, two phases.** The check starts the app once with its saved settings, switches Eye width to Full and holds 40 s, then to Panel and holds 40 s. Each phase's summary uses the samples after the 10 s settling the other checks use, so 30 s of readings remain, the wait the manual comparison asked for. One run keeps the app, scene and tracker the same between the two readings.
- **The answer is asked, not inferred.** After the readings the check keeps Panel on screen and asks the person to look at thin edges, small text and the hand. Enter alone switches between Panel and Full through the same route, so the person can compare as often as they like; typed words end the question and are logged with the Eye width on screen at that moment. An unattended run asks nothing and logs that it did not ask.
- **The log says when the comparison cannot differ.** Where the page reports a shown width that is not below the page width, Panel draws the same as Full and the results say so. Where the page reports nothing within 10 s, the results say Panel drew the whole width and to update XR Build. Where Panel was asked but the status still shows the page's whole width, the results say Panel did not take effect.
- **Pacing follows the host's words.** The host names tracking rates in fps since Sync render with tracking was retuned; the pacing summary accepts fps and the older Hz. The page logs `[render] eye width ...` when Eye width changes what it draws, so the summary starts a new state at that line too.
- **Menu width.** The menu pads check names to the longest one, so `eyewidth` keeps the columns aligned.

## Risks / Trade-offs

- An app the core ships is read-only and the panel refuses its Render changes; the check stops with the panel's reason. The person runs it with an app of their own.
- At a page capped at 60 fps the fps readings may not differ even where Panel saves GPU time; the drawn size and the person's answer still show what changed.
