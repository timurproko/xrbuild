# Proposal

## Why

Apps, Plugins, Settings and Design display left-side lists, but page-specific markup and styling give their cards, headings and gutters different spacing. Make the Apps sidebar the reference and share its list structure so these pages cannot drift independently.

## What Changes

- Reuse one design-system sidebar list for the four left navigation surfaces, with shared container insets, section labels, item cards, and empty and add rows.
- Keep each page's existing header, item content, and interactions, including Apps tabs, search, rename and drag-and-drop.
- Document the component and demonstrate it with neutral example items in Design Main. Compare before and after at the same viewport and exercise the affected UI with focused tests.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Extend the Apps project-list spacing contract to all left-side list sidebars.

## Impact

Control panel UI CSS and list rendering, the Design gallery, and targeted browser coverage. Shared CSS is part of the audited packaged prerequisite resources, so affected pins must be reviewed without changing the audit rules. No API, storage or workspace changes.
