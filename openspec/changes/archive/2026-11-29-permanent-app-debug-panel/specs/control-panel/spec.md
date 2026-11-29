## ADDED Requirements

### Requirement: Content-fit workspace sidebars

Apps, Plugins, Settings, Design, Hands and Debug sidebars SHALL fit their visible content rather than fill unused viewport height. Long content SHALL remain bounded by available height with scrolling. Existing sidebar widths, resize preferences, sticky positioning where applicable and narrow-screen layouts SHALL remain intact.

#### Scenario: Short content or a smaller active tab
- **WHEN** a sidebar has a short list or the person changes to a shorter tab
- **THEN** its card shrinks to the visible content instead of retaining a stretched empty region

#### Scenario: Long sidebar content
- **WHEN** content exceeds the available viewport height
- **THEN** the sidebar remains bounded and its contents scroll without hiding controls or changing its saved width

### Requirement: Reusable compact dropdown

The shared design system SHALL expose an opt-in compact native-select enhancement with a 28px control, stable longest-option sizing and end-aligned popup positioning. It SHALL preserve normal select semantics, keyboard navigation, disabled states and viewport bounds. The Design gallery SHALL show enabled and disabled examples; Apps Debug profiles and the Design case picker SHALL reuse this component.

#### Scenario: Stable compact selection
- **WHEN** a compact dropdown changes between short and long option labels
- **THEN** its longest-option width remains stable, adjacent controls do not move and its popup aligns to the requested edge within the viewport

#### Scenario: Balanced Debug header
- **WHEN** the app Debug header is visible
- **THEN** its title, enable switch and compact dropdown share a vertical center, with balanced whitespace above the controls and before the widgets

### Requirement: Missing provider validation uses a toast

An app launch rejected because Hands lacks a provider choice SHALL show the shared non-blocking toast with an Open Hands action rather than a generic failure dialog. Repeated attempts SHALL replace the same toast. The launch SHALL remain rejected, and unexpected failures SHALL retain their detailed dialog.

#### Scenario: Recoverable provider choice
- **WHEN** a launch responds with the missing Hands provider validation
- **THEN** an accessible toast explains the missing choice without opening a modal or admitting a run

#### Scenario: Unexpected launch failure
- **WHEN** a different or unexpected startup failure occurs
- **THEN** the existing detailed error presentation remains available

### Requirement: Consistent header and action geometry

Design maintenance badges SHALL follow the title before its right-hand case picker. Hands' preset icon SHALL share the trailing edge inset used by shared header action icons. Circled check/error icons SHALL share frames, ring dimensions and stroke weights with optically balanced inner glyphs. Shared add actions SHALL use solid borders at rest and on hover or keyboard focus.

#### Scenario: Shared header icons and maintenance
- **WHEN** Design or Hands headers are displayed
- **THEN** maintenance stays beside the page title and the preset icon's trailing inset matches standard header actions

#### Scenario: Solid add actions
- **WHEN** a New project add action is idle, hovered or keyboard-focused
- **THEN** its border remains solid and its hover uses the same surface, neutral border and foreground as ordinary sidebar items, without changing dimensions, keyboard focus or disabled semantics

### Requirement: Shared thin tab and search indicators

All text, activity, compact, icon and legacy tabs SHALL use one design-system indicator with a 1-pixel rounded accent underline aligned to the divider. Search underlines SHALL use the same thickness. Selection changes SHALL animate consistently even without DOM IDs, entry and resize SHALL snap to the selected tab, and reduced motion SHALL disable transitions. Icon tab strips SHALL align their first visible icon and trailing action icon with equal optical insets, including after overflow changes.

#### Scenario: Consistent underline geometry
- **WHEN** tabs or search render on any core page
- **THEN** their indicator has the same 1-pixel height, colour, edge shape and divider alignment

#### Scenario: Compact icon edges
- **WHEN** tabs switch to icons or the visible overflow selection changes
- **THEN** leading and trailing icon frames remain equally inset using shared component geometry

### Requirement: Shared tab-block motion and bright selection

Selected tab text/icons and sidebar choices SHALL use the theme foreground, white in dark mode. Pointer and keyboard tab changes SHALL reuse the shared 220ms card/sidebar height transition. Rapid switches SHALL retarget; reduced motion SHALL skip interpolation. Cleanup SHALL restore natural sizing and scrolling without transient scrollbar flashes or clipped underlines.

#### Scenario: Compact sidebar tab change
- **WHEN** the person switches Hands, Debug or another tabbed block between different content heights
- **THEN** its container animates to the new height without transient scrollbars or losing the selected underline

#### Scenario: Interrupted motion and cleanup
- **WHEN** tabs switch rapidly, reduced motion is enabled or an animated block is disposed
- **THEN** motion retargets from its current height or skips interpolation, and completion or disposal restores natural sizing and scrolling

### Requirement: Immediate shared preset menus

Preset icons SHALL open their menu synchronously with cached choices or an initial loading row, without disabling the trigger for read requests. Background reads SHALL be deduplicated, preserve revision-protected mutations and never reopen dismissed menus. Hands legacy import SHALL be deduplicated and retryable.

#### Scenario: Slow preset read
- **WHEN** a cached or initial preset read is delayed
- **THEN** clicking the icon immediately opens or closes the menu, cached choices remain usable, and late responses cannot undo dismissal or overwrite completed edits

### Requirement: Matched run controls and FPS badges

Shared Play/Stop buttons SHALL be square and use the same 34-pixel height token as header FPS badges, without changing accessible Start/Stop labels, tooltips or focus behavior.

#### Scenario: Header consistency in either run state
- **WHEN** a header displays Play or Stop beside an FPS badge
- **THEN** the button width and height equal the badge height

### Requirement: Shared sidebar sizing and balanced footers

Hands and Debug SHALL share the 340-pixel tool sidebar default, independent of initial stacked layouts. All resizable sidebars SHALL clamp to the shared 270-pixel compact minimum while preserving independent tool widths. Sidebar footers SHALL use the same 16-pixel bottom inset as other cards without an extra trailing add-action margin.

#### Scenario: Minimum width and footer
- **WHEN** the Apps sidebar is resized smaller or ends with New project
- **THEN** it clamps at 270 pixels and its last button ends 16 pixels above the inside bottom edge

## MODIFIED Requirements

### Requirement: Module navigation paints its shell independently

Apps, Plugins, Settings, Hands, Debug, Calibration and Design SHALL share Loading feedback delayed by 400ms until critical content and required resources settle. Pending content SHALL retain layout while hidden and inert. Only title and usable page menu SHALL remain in pending headers. Independent background scans SHALL not gate Apps. Errors, overlapping views and page exit SHALL clean up loading state.

#### Scenario: Delayed module data
- **WHEN** a person follows a module menu link while its content request is delayed
- **THEN** the header remains visible and usable, Loading appears only after the shared delay, and other header controls return after readiness

#### Scenario: Font service unavailable
- **WHEN** remote fonts are slow or unavailable during module navigation
- **THEN** the header paints with fallback fonts while Loading waits for required resources, including non-lazy images and fonts, and settled failures do not leave it stuck

#### Scenario: Fast content
- **WHEN** content and resources become ready before the threshold
- **THEN** Loading never appears

#### Scenario: Slow content or resources
- **WHEN** either content initialization or required resources remain pending beyond the threshold
- **THEN** Loading appears and remains until both are ready, rather than using a fixed display timeout

#### Scenario: Overlapping views and exit
- **WHEN** a newer view begins before an older one settles, or the page exits
- **THEN** older completion cannot clear newer loading and exit cancels delayed feedback
