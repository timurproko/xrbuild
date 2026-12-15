# Tasks

## 1. Shared lists

- [x] 1.1 Capture the four left sidebars before changing the UI, using neutral fixture data and recording viewport, scale, theme and route state for matching after captures.
- [x] 1.2 Implement and document the shared sidebar list structure and spacing in the design system. Migrate Apps, Plugins, Settings and Design to it and remove redundant list styling. Assert equal insets, label indentation, item/group gaps, add/empty rows and bounded scrolling in a focused browser test.
- [x] 1.3 Exercise selection, Settings module links, Apps search, section rename and drag/drop, and Design scenario selection with the focused sidebar, shell, plugin and gallery browser tests. Align any old appearance-only assertions with the shared geometry.
- [x] 1.4 Review the exact prerequisite stylesheet output and marker changes, repin affected resources, and run the focused prerequisite view test to cover the existing audit and rendering parity.

## 2. Gallery example

- [x] 2.1 Mount an interactive, local-only sidebar list specimen in Design Main Navigation showing grouped cards, selected and unselected rows, and empty and add rows. Extend the gallery browser test to verify the shared component and its local interactions.
- [x] 2.2 Capture matching after views, compare all four sidebar pairs and attach the neutral evidence to the draft PR. Keep the image files under ignored `.artifacts/sidebar-list-unify/` and close all disposable instances before reporting.
