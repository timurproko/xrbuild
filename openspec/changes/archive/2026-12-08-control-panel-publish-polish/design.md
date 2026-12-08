## Context

These are follow-ups to the merged control panel live updates, found while using the panel on real apps. Each is
small and local to the page, the WebXR publisher or the icon renderer.

## Goals / Non-Goals

**Goals:** every publish ends visibly; Localhost works with no certificate and after a restart; release actions never
act on a stale list; busy controls keep their place and label; cards, icons and Settings follow the shared look and
the Input list.

**Non-Goals:** a new publisher, a certificate creation flow, or changes to how packages are built.

## Decisions

- **Localhost resumes on read.** The publisher's `status()` and `catalog()` start the loopback server for a recorded
  publication, so no extra start hook is needed. When it cannot serve, the state is `failed` with a reason that says
  what to do; the page shows it as a calm status note, not a publication failure.
- **One spinner per row.** `busyAfter(label)` in the design system draws one small spinner with status text after the
  row's last button; the busy button keeps its label, is disabled and `aria-busy`. This avoids layout jumps.
- **Release actions read fresh.** Activate and Delete re-read the project before they start; a deleted release leaves
  the list at once; a refused one stays chosen with the reason in a toast for that attempt only.
- **Transparent default icon at the source.** The renderer writes RGBA with a soft edge; every consumer renders it on
  demand, so existing apps get it without re-creating anything. The host exe's built-in `.ico` keeps its opaque tile
  and stays byte-identical, so no host rebuild is needed.
- **Card tags are shared chips.** The tag uses the shared `.state` chip unchanged and is centred in the card by the
  grid, instead of a smaller variant nudged toward the name.
- **Hands follows the platform.** The Hands section is hidden when the preset's hands do not run on the platform (a
  mismatch), as the Input list does; a preset that only needs a provider chosen keeps its section, where that is set up.
- **Rebuild before Restart.** Changed page files still want a restart first, except while a Rebuild is needed: the
  Rebuild restarts the panel by itself, so Restart shows only if it is still needed afterwards.
- **A locked Build keeps its choice.** Until the packagers load, Build's platforms are unknown; pressing Build only shows
  the locked tab, and Settings is drawn from Build's saved choice instead of the app's current (Run) platform.
- **Live list like Builds.** The Publish tab lists the live publishers with the Builds list's section, rows and
  folding, one line each in the Builds row's title style: the address, version and age; the edge bar is the served
  state. A row's delete button is the Builds one and unpublishes from that row's publisher, so the form has no
  Unpublish. The job keeps the form's publication and carries its target publisher apart, so the form never switches
  publisher.
- **A version's menu.** The action row is Publish or Activate alone. Open… and Delete are the shared context menu of
  a version in Live version (right-click, or the context-menu key or Shift+F10), not buttons beside Activate.

## Risks / Trade-offs

- A packager that assumed an opaque default icon now gets an alpha channel. Packagers already take uploaded icons
  with alpha, so this is the same input they handle today.
