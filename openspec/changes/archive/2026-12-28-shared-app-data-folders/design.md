# Design

## Context

The host picks its data directory before it parses arguments or reads `app.json`, because it opens its log first. A package's folder name therefore cannot come from the normal configuration read.

## Goals / Non-Goals

One shared data folder for packaged apps, local workspace logs for panel runs, and no loss of saved data when moving. Not in scope: sending logs anywhere, a log history, or GPU markers.

## Decisions

- The host reads `<exe>\app.json` once, early, for the single key `dataFolder`, only when the panel did not give a data directory. The same name rules run in the panel at Build and in the host, so a hand-edited name that escapes the data root is ignored and the app keeps its own folder.
- A package built before this change has no `dataFolder` and keeps its own folder, so nothing moves for it.
- The move is one directory rename. A target that exists wins and the earlier folder stays where it is; a failed rename keeps the app on its earlier folder. A folder without `cef_cache` or `logs` is never moved, because it may be another publisher's shared folder.
- Panel runs pass `APP_HOST_LOG_DIR`. The data folder, and so the browser cache and hand timeline files, stays in the panel's local data folder.
- Old logs are not copied: the saved choice is that there are too few builds to need a fallback.

## Risks / Trade-offs

- A first start after the change moves the folder; a second host that runs from the old path at the same time is excluded by the host's single-instance rule.
- Logs now sit in the workspace, which may be a Git repository; ignoring `logs/` there is left to the workspace.
