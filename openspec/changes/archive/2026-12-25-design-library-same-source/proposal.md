# Proposal

## Why

The Design library had drifted from the app. The Controller map page drew both controllers under LEFT and RIGHT CONTROLLER headers while the app shows one controller per Left and Right tab, and the Publisher page drew Azure as a destination row with a switch the plugin does not have. Pages that copy markup drift again with every app change. The library should be the source of truth: it renders the same components and views the app is built on, so a change to either shows in both, and it holds every component, the tokens and a sample of each distinct view, with nothing repeated. New features should be able to take their patterns from it instead of drawing UI of their own.

## What Changes

- Every library page renders the source the app runs. Component pages draw the design-system components; the parts several views drew as raw markup (the fixed-width action button, the tool button, the header brand and spacer, the header rate dock, the list under a folding card with its count, the toolbar title, the sidebar search strip) become component props or components that the app and the pages share.
- The sidebar has a tab per section: Tokens, Components (grouped by kind) and Samples (Modals, Settings, Apps, Hands, Shell). Search covers every section.
- Samples draw the app's own views through the calls the app makes, with sample data: the Controller map, Plugin card, Publisher, Workflow card, Run dock, Hands panel, Status bar, Context menu and Loading card, and one page per distinct modal (Ask dialog, Error dialog, Job progress, Dependencies, Prerequisites, Agents key, Preset save, Icon studio, Widget items).
- Pages that repeated another page (one Tokens page beside the per-kind token pages, dialog message frames that are the ask dialog with other words, tiles that copied a block drawn elsewhere) are removed. Every token the stylesheet declares is listed on exactly one Tokens page, with a new Sizes page for component sizes, layers and opacities.
- `npm run check:types` type-checks the library pages against the components and the app modules they import.
- A browser test fails when an exported component has no page whose Usage imports it, or a declared token is missing from the Tokens pages.
- Library fixtures keep browser storage in their own document, so a frame neither reads nor changes the panel's saved tabs and folds.
- A project skill, `build-ui`, tells agents to build new UI from the library's components, tokens and samples, with a table of which component answers which need.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the Design library renders the app's own source in three sections, holds every component and token once, and keeps fixture storage to itself.

## Impact

Design library pages, fixtures and sidebar under `ui/gallery/`; small additions to design-system components (`Button` `action` and `tool`, `Collapsible` `count`, `ItemList`, `Brand`, `Spacer`, `Toolbar` `title`, `StatDock`, `SearchBar`) and the app views that now use them, drawing the same markup as before; type declarations for the app modules the pages import; the browser tests that read the library; the UI documentation and the project skill. The panel's own views look the same.
