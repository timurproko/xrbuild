## ADDED Requirements

### Requirement: Panel serves browser code written in TypeScript and JSX

The panel server SHALL serve `.ts` and `.tsx` files under its UI folder as JavaScript transformed on each request without a build step, reuse the result while the file's modification time and size stay the same, and answer a file that cannot be transformed with an error that names the file and the cause.

#### Scenario: A component file is requested

- **WHEN** the browser requests a `.tsx` file under the UI folder
- **THEN** the response is JavaScript whose imports of `react` and `react/jsx-runtime` resolve through the import map to one shared React

#### Scenario: A file is edited

- **WHEN** a served `.tsx` file changes and is requested again
- **THEN** the response reflects the new content

#### Scenario: A file cannot be transformed

- **WHEN** a `.ts` or `.tsx` file has a syntax error
- **THEN** the response is an error naming the file rather than an empty or stale module

#### Scenario: A path leaves the UI folder

- **WHEN** a request for a `.tsx` path resolves outside the UI folder
- **THEN** the server refuses it

### Requirement: Panel serves React from its own vendor route

The panel server SHALL serve React, its JSX runtime, React DOM and the DOM client entry as ES modules from `/vendor/`, bundled once from the installed packages, and the panel page SHALL declare them in an import map. Dev reload, Update, dev snapshots and the freshness check SHALL treat TypeScript and JSX files like other UI files.

#### Scenario: Two modules import React

- **WHEN** two component files import `react`
- **THEN** both receive the same module instance, so hooks and context work across them

### Requirement: Design-system enhancers leave React-owned subtrees alone

Every design-system enhancer that rewrites existing markup SHALL skip a subtree marked `data-react-root`, except inside an element marked `data-react-island`, where it applies as on any other part of the page.

#### Scenario: A React-drawn control is enhanced elsewhere

- **WHEN** a select, number field, icon, help text or title lies inside a React root
- **THEN** the enhancers do not wrap, replace or move its nodes

#### Scenario: An imperative island inside a root

- **WHEN** plain DOM code fills an island inside a React root
- **THEN** the enhancers treat the island's content as they treat the rest of the page

### Requirement: React building blocks draw the design system's markup

The panel's React building blocks SHALL draw the design system's finished markup, classes and data attributes, so a page looks and behaves the same whichever side draws it.

#### Scenario: A block replaces enhanced markup

- **WHEN** a React block draws a select, number field, switch, range or tab strip
- **THEN** its markup matches what the enhancer would have produced for the same control

### Requirement: A React tab strip can opt into tab reordering

A tab strip inside a React root and marked `data-react-enhance` SHALL be enhanced by `installTabs`, which sets `draggable` on its tabs, moves them when a person reorders them and fires `xrb-tabs-reordered`. The component that draws the strip SHALL redraw on that event.

#### Scenario: A person reorders React-drawn tabs

- **WHEN** a person drags a tab of a strip marked `data-react-enhance` to a new place
- **THEN** the strip fires `xrb-tabs-reordered` and the component draws the tabs in the saved order

### Requirement: Settings sections come from a registry

The app's lower Settings card SHALL be drawn from a registry of sections, each with a stable key, a title, a rule for when the active Run platform shows it and a component. Tabs, saved drag order, attention dots, collapse and panels SHALL follow the registry, and the App card SHALL follow the Settings card as a card of its own.

#### Scenario: Existing markup stays

- **WHEN** a section is drawn by the registry
- **THEN** its DOM ids, classes and data attributes are those it had before

#### Scenario: A section is registered

- **WHEN** a section is registered and its rule shows it for the active platform
- **THEN** its tab and its panel appear, in the saved order

#### Scenario: Tab order and selection are kept

- **WHEN** a person drags a tab or selects one and the card is drawn again
- **THEN** the saved order and the remembered tab still apply

#### Scenario: A section needs attention

- **WHEN** a section reports that it needs attention
- **THEN** its tab shows the attention dot without a redraw of the others
