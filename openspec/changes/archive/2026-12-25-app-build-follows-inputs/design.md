## Context

`verifyBuildReceipt` compared the receipt's manifest time with app.json's. Source files were never read, so the same check missed source edits. Native plugin freshness compared the newest source time with the last build time. The host and components already compare content fingerprints.

## Decision

The receipt stores `inputs`: a digest plus per-file and per-manifest-field hashes, so the reason can name what changed. Callers pass the current inputs to `verifyBuildReceipt`, which compares digests and falls back to the manifest time only when a caller passes none. A receipt without `inputs` is rewritten with them when entry and output digest match.

The fingerprint is taken before the build starts, so an edit made during the build leaves the app out of date. A settings change made during the build still stops it. Launch-only fields are listed in `build-inputs.ts` with the code that reads each. App code that imports app.json and reads a listed field is not seen; Dev server reloads such code live.

Git-ignored state follows the .gitignore files from the workspace down to the app. File hashes are cached by path, size and time, and are not trusted for two seconds after a file changed, so a quick edit on a coarse clock is never missed.

Rebuild installs when the package graph is not ready, a core copy was refreshed, or a stamp of the app's `file:` dependency folders differs: pnpm copies those at install time and the package graph stamp cannot see their content.

## Risks

- A launch-only field wrongly listed would hide a needed rebuild. The list holds only fields found in launch, packaging and Platform tab code; everything else is an input.
- The first status read of a large app hashes every file; later reads reuse the hashes.
- Plugins built before this change are judged by file times until their next build.
