# Control-panel spec delta

## ADDED Requirements

### Requirement: Apps Hands preset shows live provider status

The Apps Hands preset pill SHALL show green Running when the app’s current hand provider reports running and grey Ready when the preset is ready but its provider is idle. It SHALL update without a reload and retain existing prerequisite, starting, preparing, unavailable, and error feedback.

#### Scenario: Skeleton-only run starts tracking

- **GIVEN** the app’s available preset has no active mesh layer and its pill is Ready
- **WHEN** the current app run reports that its hand provider is running
- **THEN** the pill shows green Running without requiring mesh delivery, detected hands, or a plugin version chip

#### Scenario: Provider stops

- **WHEN** the live provider stops or its owning run ends
- **THEN** the preset pill stops reporting Running without reloading and shows grey Ready if the preset is otherwise ready

#### Scenario: No matching provider evidence

- **WHEN** the app is running without a live provider report, or a live report belongs to another app or preset
- **THEN** that run or report alone does not turn the pill green

#### Scenario: Existing diagnostic feedback

- **WHEN** the preset has an existing prerequisite, starting, preparing, unavailable, or error state
- **THEN** the pill retains that state and its existing hint rather than masking it with Running

#### Scenario: Mesh is disabled for the active run

- **GIVEN** a preset with mesh enabled in its saved settings and a running hand provider
- **WHEN** mesh is disabled for the current run without changing the saved preset
- **THEN** the matching app's pill shows green Running for the provider rather than Starting for mesh, and Build still checks the saved settings

### Requirement: Managed app dev watcher tolerates scratch files and file locks

The panel's managed Vite watcher SHALL ignore app-local `.artifacts`, `.cache` and `node_modules` trees while still watching app and linked sources. Watcher errors SHALL appear in the dev log and SHALL NOT cause an unhandled watcher error to exit the server.

#### Scenario: Locked browser profile in app scratch

- **WHEN** a managed app dev server watches an app containing a browser profile under `.artifacts`
- **THEN** the scratch tree is not watched, and edits to ordinary source still reach the server

#### Scenario: Watcher reports a lock outside scratch

- **WHEN** the watcher emits a file-lock error for a watched path outside scratch
- **THEN** the dev log reports the error and the server stays up, including when the error occurs during startup

#### Scenario: An app plugin waits for watcher readiness

- **WHEN** a managed app dev server performs its first scan and an app plugin listens for watcher readiness
- **THEN** the initial readiness event reports the scanned sources, not an empty placeholder scan

### Requirement: Plugin discovery does not block panel health

The panel SHALL serve health and read-only run state without waiting for plugin discovery. Requests that require discovery SHALL wait only until the shared deadline, then receive a service-unavailable error until the in-flight work settles. Discovery slower than two seconds SHALL log the current stage and stage timings.

#### Scenario: Discovery stalls with status requests in flight

- **WHEN** plugin discovery has not settled by its deadline
- **THEN** health and read-only run state still answer, while dependent requests fail without using stale services or starting another discovery

### Requirement: Runtime keeps its label steady when folding

Runtime SHALL align the stacked heading with the leading Runtime tab without changing the saved tab order. On collapse, the tab row SHALL reveal briefly from left to right without moving its labels. With reduced motion, the tab row SHALL appear immediately.

#### Scenario: Collapse Runtime with the default tab order

- **WHEN** the person collapses the expanded Runtime card
- **THEN** the Runtime label stays visible in the same position while the other tabs reveal from left to right

#### Scenario: Collapse Runtime with reduced motion

- **WHEN** the person collapses Runtime with reduced motion enabled
- **THEN** the tabs appear at once

## MODIFIED Requirements

### Requirement: An open page shows that its panel stopped

When the panel stops and no restart/preparation is underway, the page SHALL show Session closed (muted icon, origin URL, no buttons/spinner) as a native button-less modal. The status bar SHALL stay the default bar, More alone with its actions unavailable. The page SHALL reload when the panel answers again; extension polling SHALL pause without error toasts. Confirmation SHALL use bounded health and preparation probes. Recovery SHALL wait for a bounded panel readiness response before reloading.

#### Scenario: Panel process ends while a page is open
- **WHEN** a page is open and its panel's server stops, and no preparation answers on that address
- **THEN** within a few seconds the dimmed page shows Session closed with only its origin URL and no buttons, and the status bar shows only More, with no Restart, Rebuild, Update or Session closed item

#### Scenario: Closed dialog dismissed
- **WHEN** the person dismisses the button-less Session closed dialog with native Escape
- **THEN** the page stays readable, no custom focus trap runs, and the status bar still shows only More

#### Scenario: Panel comes back
- **WHEN** the panel answers again on the same address after Session closed was shown
- **THEN** the page reloads from it by itself without requiring a Reload button

#### Scenario: Replacement is live but discovery is delayed
- **WHEN** a replacement panel answers the health probe but cannot serve the Apps page until plugin discovery settles
- **THEN** the browser keeps the existing page and continues polling until it can reload into Apps

#### Scenario: Brief interruption
- **WHEN** one status read fails but the panel answers the confirming read
- **THEN** no Session closed dialog shows

#### Scenario: Restart with no panel
- **WHEN** the person clicks Restart and neither the panel nor a preparation answers
- **THEN** the page shows Session closed instead of Restart failed with a network error

#### Scenario: Extension polling during closure
- **WHEN** a plugin request encounters a transient unavailable panel and the core marks the session closed or restarting
- **THEN** it shows no failed-fetch toast, pauses reads while closed, and resumes through existing recovery/reload without suppressing genuine plugin-operation errors

#### Scenario: Maintenance status cannot complete while the panel is live
- **WHEN** maintenance status or the live stream fails while discovery is delayed and the panel answers the health probe
- **THEN** the page does not show Session closed

### Requirement: The project list has one even gap

The Apps, Plugins, Settings and Design left-side lists SHALL match the Apps reference: the card's inline inset above, beside and below the list; section labels inset to the card's content edge; and consistent label-to-first-item, item-to-item and inter-section gaps. Empty and add rows SHALL share the list inset. Each surface SHALL preserve its item content, header and interactions.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

#### Scenario: Grouped lists with and without a header

- **WHEN** Apps, Plugins, Settings or a grouped Design case shows multiple sections
- **THEN** the first list element starts one inset below the header divider or the inside top edge, as applicable, and headings and cards use the same inset and spacing across pages

#### Scenario: Shared sidebar list example

- **WHEN** the user opens the Navigation examples in Design Main
- **THEN** the catalog shows the shared sidebar list with grouped item cards, selection, an empty row and an add row, without writing workspace state

### Requirement: Shared sidebar sizing and balanced footers

Hands and Debug SHALL share the 340-pixel tool sidebar default, independent of initial stacked layouts. All resizable sidebars SHALL clamp to the shared 270-pixel compact minimum while preserving independent tool widths. Tool sidebar footers SHALL keep their 16-pixel bottom inset. Left sidebar lists SHALL use their inline inset at the bottom, without extra trailing add-action margin.

#### Scenario: Minimum width and footer

- **WHEN** the Apps sidebar is resized smaller or ends with New project
- **THEN** it clamps at 270 pixels and its last button ends one list inset above the inside bottom edge
