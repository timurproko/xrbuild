## Context

A Debug Test runs in the panel's own process. Each check writes its progress through the panel's callbacks (`instruction`, `question`, `reading`, `part`); the Debug Tests server turns them into the run state the page polls about once a second while a test runs, and saves the run with its report when it ends.

## Decisions

### The wait's deadline comes from the engine

`tools/pc-checks/waits.mjs` is the one place a timed wait is written. `countDown(seconds, then, { upTo })` gives the panel `{ until, upTo, then }`, where `until` is a time on the panel's clock, and returns `end()` for a wait that ended sooner; `countedPause` wraps a plain hold. The Quest connection test's `readings.hold` and `readings.until` use it. The server keeps the wait in the run state until the step's next instruction, question or answer, and sends its own clock with the state, so the page counts against the panel's clock: a reopened window, a slow page or a slow poll shows the true time left. A wait that ran out keeps its `then` text until the step says something new.

The count is a design-system `Countdown` (m:ss in tabular figures, a fixed width, "left" or "at most") in a `timer` role, which is not live, so screen readers do not hear every second; the line beside it is a status that announces the `then` text once at zero.

Alternatives: a count that starts when the page sees the wait would drift with polling and reset when the window reopens; numbers in the instruction text would be spoken each second.

### Step totals grow rather than being passed

`STEP_COUNTS` were out of date for Headset stereo photos (four switches per link, not two), WebXR Hands recording (no entry), Embedded Headset package and Headset VR and MR. They now match the steps each runner logs, and `step()` raises the total when a relaunch repeats steps, so no line reads `Step N of M` with N above M.

### Each finding names its step

A finding (`faults`, `missing`, an error's `faults`) may be `{ part, text }`. The server marks that step failed or incomplete; `part: null` is the run as a whole and leaves every step's own result. A step the run finished with no finding of its own is Done, unless a finding without a step could be its own, when it shows nothing. The steps' outcomes are saved in the run and its report. A run saved before has none, so the page shows its outcome only on All steps and on a step run alone.

### The running dot is the design system's status dot

The `.run-dot` rules and the corner placement of the pill that holds one move from `pages/style.css` to `design-system.css`; the Apps and Plugins rows keep their look because their other badges keep their own rule. The test window puts the same dot in its header's top-right corner, 8 px down and 10 px in, outside the title's padding and away from the centred drag handle.

### One row space

`--ds-space-row-end` is the space after a row's last badge: an Item's right padding and a choice row's, less the button's 1 px frame. A choice row's line is as tall as an Item's line of icon buttons (`--ds-icon-button-size`) and stays at the top of a row made taller by its neighbours; the list in a tab panel starts at an Item's block padding less its row's frame. The tab panel no longer moves between the tabs.

## Risks / Trade-offs

- Prerequisites' badges are plain rows without the row space, so the Tests badges now end 12 px inside them. Results' placement was chosen.
- Tests and Results rows keep their heights; in a narrow window the Tests rows keep their content at the top instead of the middle.
