## Context

Plugin discovery, the background keeper pass, the host notice check and activation each ask for component readiness, and each
ask hashed the installed components and their sources in full (1.2 to 8.6 s on a busy computer). The page's Update hand-off
waited for the host read, which runs that check.

## Decisions

- The source fingerprint is cached with a stamp of file sizes and modification times over the same files it reads (the
  `embedded/` sources without omitted folders, the core source trees and files). A changed stamp hashes again; an unchanged one
  reuses the shared answer. A failed read is never kept.
- A generation's installed fingerprint is kept per generation until a rebuild ends, successful or not: a generation is written
  once, and a rebuild is the only thing that replaces it.
- A stand-in console tab opens when it is the tab the drawer last showed, with the text Refreshing; the extension's own tab
  replaces it without passing through Logs.
- The tab strip watches child changes and re-observes tabs, so the underline is placed again when a tab before the selected one
  comes or goes.

## Risks

- Installed component files edited by hand during one panel run are noticed after the next rebuild or restart, not at once.
