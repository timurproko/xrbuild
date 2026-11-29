# Design

## Exported layout

```text
<app-name>/
  start.cmd, start.sh      install pinned dependencies, then run
  README.md                how to run, generated from neutral text
  package.json, lockfile   the app's own, with the runtime as a local dependency
  src/, public/, ...       the app source as staged by the pipeline
  vendor/runtime/          the neutral runtime package source
  native/                  host, its runtime and plugin payloads (when the app needs them)
  config.json              frozen provider selection for the native host
```

## Start scripts

`start.cmd` checks for Node, installs from the lockfile and starts the app. With `native/` present and `--native` (or a native-only input), it builds the web output and launches the bundled host on it; otherwise it opens the development server in the browser. `start.sh` offers the browser path only.

## Host naming

Plugin discovery accepts a neutral plugin file prefix and entry point beside the current ones, so staged output can use neutral names. If a binary still holds a marker after renaming, the export fails rather than shipping it; the reviewed exception list from step 1 does not apply to the source target.

## Gear menu

A gear icon replaces `{}` on the right of the project header, using the existing anchored menu pattern. Items: **Export…** (source target) and **Open JSON** (the previous `{}` action). Export runs as a background job with log lines and opens the output folder on success.

## Out of scope

Pushing the exported tree to a repository (a later target) and redistribution consent for licensed models (handled by the payload flag from step 1).
