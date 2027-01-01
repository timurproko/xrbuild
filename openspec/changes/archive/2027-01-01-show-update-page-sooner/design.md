## Context

Plugin discovery, the background keeper pass, the host notice check and activation each ask for component readiness, and each
ask hashed the installed components and their sources in full (1.2 to 8.6 s on a busy computer). The page's Update hand-off
waited for the host read, which runs that check.

## Decisions

- The source fingerprint is cached with a stamp over the same files it reads (the `embedded/` sources without omitted folders,
  the core source trees and files): each file's device, inode, mode, link count, size, modification time and change time. A
  changed stamp hashes again; an unchanged one reuses the shared answer, and concurrent asks share one run. A failed read is
  never kept.
- The installed output is not cached: it is walked on every ask, because it has no cheaper check and an edit to it must fail
  closed.
- A stand-in console tab opens when it is the tab the drawer last showed, with the text Refreshing; the extension's own tab
  replaces it without passing through Logs.
- The tab strip watches child changes and re-observes tabs, so the underline is placed again when a tab before the selected one
  comes or goes.

## Risks

- Every ask still walks the installed output, so a readiness check costs that walk even when nothing changed.
