# Design

## Context

Packaged headset apps are built with Bubblewrap and Google's Android Browser Helper and display standalone, so Meta's browser may open them as a flat window. XR Build Dev already launches pages in Meta's immersive WebXR tab through Meta's own helper, which the packager can reuse.

## Goals / Non-Goals

Package apps with Meta's helper so they open the published page immersive. Keep apps pointing at their published page with no executable copy of the app (the retained source archive stays), keep the signing key and update path unchanged, and keep Build offline. No embedded-app packaging and no change to publishing; the publisher's association record for the package remains the person's step.

## Decisions

- Patch the generated project with fail-closed string edits. The generator exposes no manifest hooks, so a change in its output stops the build instead of producing a flat app.
- Download Meta's helper only through a Setup step that shows its license link and requires acknowledgment, as the Packaging library does for Bubblewrap. Build reuses the recorded, digest-checked copy and never downloads on its own.
- Read the helper once per build, compare it with the digest recorded at verification and stage those bytes, so Gradle compiles only verified bytes.
- Keep the helper outside the build capability's read grants, because the output folder may not overlap the grants that the panel refuses.
- Warm the offline Gradle cache with the helper's dependencies during Packaging library Setup, after verifying the helper and before any tool moves or the library is replaced. A workspace whose cache predates the helper runs that step again by hand; refreshing it automatically and repairing a corrupt helper are follow-up work, so this change stays a small usable step. Build stays offline.
- Share the download, pin and dependency list with XR Build Dev instead of copying them.

## Risks / Trade-offs

- A new generator version may change the template. The patches then fail the build with a clear message, which needs a code update.
- Meta's browser closes the page when the published `assetlinks.json` lacks the package and certificate, so the association record must exist before installing.
