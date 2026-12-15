# Design

## Context

Apps already uses the workspace sidebar shell, but its list presentation is split across generic rules and `#projects` overrides in `packages/control-panel/ui/style.css:305-344`. Plugins and Settings use the same row class without the Apps-only spacing. Design uses a separate borderless choice list. Use Apps as the visual baseline, not the current Plugins or Design styles.

### Sidebar inventory at the plan base

| Surface | Source | Disposition |
| --- | --- | --- |
| Apps | `packages/control-panel/ui/index.html:27`, `packages/control-panel/ui/app.js:732` | Migrate Active, Archive, search hits and empty/error states. Keep the tab/search header and project-specific controls. |
| Plugins | `packages/control-panel/ui/index.html:39`, `packages/control-panel/ui/app.js:4979` | Migrate Core/Custom groups and the empty state. Keep icons, role subtitles, issue dots and disabled-but-selectable entries. |
| Settings | `packages/control-panel/ui/index.html:44`, `packages/control-panel/ui/app.js:5395` | Migrate the ungrouped All card and Core/Custom groups. Keep module routing and selection. |
| Design | `packages/control-panel/ui/design-system.html:24`, `packages/control-panel/ui/design-system/gallery.js:114` | Migrate the category/scenario lists in all cases. Keep the heading, case picker, selected-state semantics and case-specific responsive layout. |
| Recordings | `embedded/plugins/hand-recorder/browser.mjs:6`, `embedded/plugins/hand-recorder/browser.mjs:96` | Console drawer tab with a recording library, not a left sidebar. No migration. |
| Hands | `packages/control-panel/ui/hands.html:50`, `packages/control-panel/ui/hands.css:95` | Right-side tabbed setup, adjustment and layer controls, not left navigation. No migration. |
| Debug | `packages/control-panel/ui/debug.html:27`, `embedded/plugins/debug/browser/debug.css:3` | Right-side Widgets/Overlay controls, not left navigation. No migration. |
| Calibration / Cameras | `packages/control-panel/ui/calibration.html:20` | Page content cards with camera and saved calibration controls, not a sidebar. No migration. |

## Goals / Non-Goals

- Give all four left lists a single structural and visual contract for the scrollable body, section heading, item card, empty row and add row.
- Preserve the current Apps geometry and the pages' existing interactions, width, sticky/scroll behavior and responsive topology. Do not convert forms, console libraries, dropdowns or tool panels into sidebar lists.

## Decisions

1. Build on `xrb-workspace-sidebar` and its existing scrollport, with one shared `xrb-sidebar-list` family and shared render primitives. The shared layer emits structure and styles, not app state or events. The caller supplies the header, row content, selected semantics and page-specific hooks such as draggable attributes. Preserve native buttons/heading elements and stable hooks used by rename, drag, focus and scroll restoration. Reuse shared empty and add treatments; do not make a parallel set of page skins.
2. Put list geometry in `design-system.css`, replacing the copied product selectors rather than adding overrides to each page. Use `--card-inline` for all four list insets (18 CSS px at the plan base), the Apps 12px optical label inset and 8px card and heading gap, and the shared section and card spacing for larger breaks. Measure the rendered Apps baseline first so the effective section gap and the add/footer spacing survive removal of cumulative margins. Keep page-level topology and feature state styling out of the component. Use the same card surface and spacing for Design's text-only choices without inventing icon slots; the dedicated choice-list primitive remains available for non-sidebar examples.
3. Keep the shared chrome (including scroll masks, section pinning and focus inset) and the existing per-page interaction code. Check narrow layouts and long lists before removing legacy rules; keep only functional hooks or feature styling still needed. Add the example to Design Main's Navigation catalog at `packages/control-panel/ui/design-system/components.html:58`, using the actual shared component and local-only actions.
4. Review the exact shipped stylesheet changes and repin only affected entries in `packages/control-panel/src/prerequisite-resources.ts`, following `docs/user-prerequisites.md`. Keep the same marker and integrity checks; sidebar styling must not change the setup dialog or add visible branding. Avoid pulling the new list renderer into the packaged setup bundle.

## Risks / Trade-offs

- Changes to section wrappers or margins can affect sticky headings, empty-section drop targets, focus rings and rename alignment. Preserve the existing hook relationships or migrate consumers with them; compare computed gaps and run the existing inventory interaction tests.
- Design's cases currently use compact plain rows, including a narrow case layout. Keep that responsive topology and its selection/query behavior while adopting the card component. Adjust any assertions that encode the superseded look to assert the shared layout instead.
- The Apps sidebar footer's old 16px assertion predates the equal-inset rule. Measure the baseline and assert the live inset token for left lists, retaining the existing 16px tool treatment.
- The repository and PR are public. Use the supplied screenshots as local references only. Capture and attach before/after pairs from a disposable fixture with neutral app/plugin data, same browser size, scale, theme and route state, storing images and scratch under the ignored `.artifacts/sidebar-list-unify/`. Attach the pairs in a PR comment rather than committing them or altering the checklist body. Record the viewport and states. Stop the disposable browser and server before reporting.

## Migration Plan

Capture the baseline before changing UI files. Migrate the four renderers and remove redundant rules together, then document and demonstrate the shared component and attach comparison evidence. No configuration or data migration is needed; rollback is a code revert.
