# Proposal

## Why

XR Build counted an app's browser build as current only while app.json kept the exact saved time recorded at the last build. Every settings save, Platform tab switch and package Build rewrites app.json, so Rebuild came back although no build input changed, and each Rebuild ran a full package install and bundle for identical output. The same check also counted a build as current after a source file was edited.

## What Changes

- The build receipt records a content fingerprint of the build inputs: the app's files except the build output, node_modules, core copy backups and git-ignored state; the manifest without launch-only fields; and the workspace package files.
- A manifest field is launch-only only when the panel's code shows it reaches the app at launch, packaging or publication and never the bundler. Unknown fields stay inputs; componentLibraries and componentSettings stay inputs.
- Run, preview, Build, Publish, export and Rebuild use that one check. Publish no longer rebuilds an app whose build is current.
- A receipt without a fingerprint is adopted once when its entry and output still match, so the upgrade alone rebuilds nothing.
- An app Rebuild installs packages only when the package graph changed, a core copy was refreshed or a local `file:` dependency changed.
- Native plugin freshness compares a content fingerprint of the plugin sources recorded at build time, as the host already does, instead of file times. A plugin built before this change keeps the file time check until its next build.
- File hashes are reused while a file's path, size and time are unchanged.
- The rebuild reason names what changed, such as a file, a setting or the workspace package files.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: App builds and native plugins count as current by their inputs.

## Impact

Control-panel build receipt, Rebuild, Run, Build and Publish preparation, native plugin freshness, one new fingerprint module and its tests. The Rebuild label, toasts and dialog are unchanged; later parts of the same plan add background rebuilds and remove the prompts.
