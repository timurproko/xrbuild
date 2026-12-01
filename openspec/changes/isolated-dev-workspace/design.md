# Design

## Context

See proposal.md for motivation. Workspace binaries live in plugin bin folders, native receipts bind to source/core paths, and hand-processing runtimes live in the user's home with source-bound content receipts. Package-manager links need relocation, not write-through copying.

## Goals / Non-Goals

Goals: reusable task-local integration snapshots with visible freshness, isolated settings and existing built runtimes. Non-goals: syncing edits back, cloning Git history, provisioning absent private dependencies, sandboxing arbitrary trusted plugin/project code, or enabling concurrent hardware capture.

## Decisions

- Use a new explicit development command rather than changing normal launches or pointing a task at a live writable workspace.
- Store a workspace and isolated home together under an ignored snapshot root. Override the child's home and local application-data environment so both core and plugin-owned home-based storage resolve locally. Explicitly select the copied project root, ignoring ambient project-root overrides.
- Copy plain file contents, exclude Git/build caches, retain installed dependencies and plugin binaries. Materialize internal package-manager links as plain independent files; report and omit dangling package-manager aliases, refuse outside/cyclic links. Never copy CMake build trees containing source-absolute output paths.
- Validate native compatibility before importing owned binary builds. Validate installed hand-processing receipts and content before rebinding only the copied receipt's source path; preserve normal verification on use. Copy companion installed device generations from the same runtime namespace without download caches; their plugin-owned installation checks remain unchanged. Do not execute plugin setup or installers.
- Rebase pnpm's absolute virtual-store metadata into the copied workspace and isolate package-manager caches. An older snapshot receives this generated-metadata-only repair once without asset recopying or settings replacement.
- Ordinary relaunch scans source plugin metadata/stamps and reuses the existing snapshot unchanged. Explicit --refresh prepares a fresh sibling tree and retains the previous snapshot as a backup, so settings replacement is deliberate and recoverable.
- Lock preparation and a running launch against concurrent refresh. Refuse occupied ports without stopping or switching a panel. Block Update in snapshot mode to preserve the development branch and prevent Git ancestry from treating a Git-less snapshot as the core checkout.

## Risks / Trade-offs

- Large dependencies/runtimes make initial copy and explicit refresh slower → reuse with no content copies on normal relaunch and log preparation stages.
- Trusted code or explicit external configuration can reference machine resources → document that this is storage isolation, not a security sandbox; preserve receipt checks and refuse filesystem-link escapes.
- Native host and ABI changes can invalidate existing builds → retain normal compatibility checks; builds of this core remain task-local and never rebuild the source installation.
- Source may change during preparation → compare plugin freshness before/after preparation and reject a changed snapshot.

## Migration Plan

Opt-in command only; existing user/repository launches remain unchanged. Stop the disposable panel before refresh. A retained sibling backup permits manual recovery of previous development settings.
