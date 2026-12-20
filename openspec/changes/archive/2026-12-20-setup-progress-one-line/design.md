# Design

## Context

A plugin setup reports progress through `install({ onProgress })`, and core formats each event as a job line, such as `download: 18.1 MB of 53.3 MB (34%)`. Downloads report every chunk they receive, and core's shared Python polls the package cache every 1.5 seconds. Core logged a new line whenever the formatted text changed, which for a byte count meant every 0.1 MB. The job keeps its lines on the server, the setup dialog reads them from the job, and the Jobs drawer appends streamed lines with the same shared rules.

## Goals / Non-Goals

Show each byte-counted step as one line that moves forward, written no more than once per whole percent, in the setup dialog and the Jobs drawer. Changing the progress event shape, the dialog title, the step counter or the per-item lines of item counts is not part of this change.

## Decisions

- The install logs a byte count when its step, total or whole percent changes. A 53.3 MB download then writes at most 101 lines instead of one per 0.1 MB.
- The shared job line rule replaces the last line when it is a setup byte count and the new line is a count of the same step. Applying the rule where lines are appended keeps the server's job log and the pages that append streamed lines in agreement, as the packager's per-entry rule already does.
- An item count of the same step also replaces a byte count, so a package step that closes with its wheel count ends as one line.
- An item count after an item count is kept, because a setup reports each item of a long step, such as each module a self-check imports, to show it is still working.

## Risks / Trade-offs

- The rule recognizes a setup count by its text. A line from another job that matched the exact `<step>: <n.n> MB of <n.n> MB (<p>%)` form would also collapse → only plugin setups produce that form.
- A byte count no longer shows every 0.1 MB, so a slow download moves in whole percents → on the 330.5 MB package step one percent is about 3.3 MB.

## Migration Plan

Nothing is saved or migrated. Reverting restores one line per change of the MB figure.
