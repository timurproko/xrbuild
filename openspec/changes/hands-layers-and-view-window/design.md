# Design

## Context

This is one cumulative fix PR from hands-on testing of the development panel. Each item is small; they share the Hands page and the panel's feedback components.

## Goals / Non-Goals

Goals: make every installed plugin work from the development panel, give the two layer kinds one place to be added, keep the provider skeleton readable under correction, and let the 3D view live on a second display. Non-goals: changing preset formats, app drawing, or how correction runs.

## Decisions

- **One picker, sections keep their state.** The Layers tab shows a single grouped dropdown. Each section (Filters, Hand mesh) keeps its own hidden picker and layer card; a pick is forwarded to that section, so saving, revisions and runtime status stay unchanged.
- **Corrective colour is a viewer preference.** Apps draw only the corrected skeleton, in preset colours. The colour exists to tell the two skeletons apart in Hands, so it is stored per browser, not in the preset. The provider skeleton gets the full preset appearance minus the pinch/grab indicator, which only the corrected skeleton (what apps receive) shows.
- **View on another display.** A browser enters fullscreen only on a click inside the window. The view window covers the chosen display and fills it on the first click, or at once when Chrome's `AutomaticFullscreenAllowedForUrls` policy allows this site. The panel writes that machine policy through an elevated `reg` call and refreshes policy with `RefreshPolicyEx`; Chrome will not open `chrome://` pages from the command line, so the policy page opens through a new tab and a paste.
- **Snapshot outside Git.** MANO's runtime check rejects any path under a `.git` ancestor. The default snapshot moves under the user's home, one per checkout; an explicit in-repository `--workspace` still works and warns.
- **SDK closure follows lazy imports.** The served SDK is an allow-list. Its test now walks `import()` too, so a module the corrective skeleton loads on demand cannot be left out again.

## Risks / Trade-offs

- Writing machine policy needs elevation; a refused prompt leaves the policy unchanged and shows an error toast.
- The policy page helper depends on Chrome's new-tab window title; when it is not found it logs a warning instead of typing elsewhere.
