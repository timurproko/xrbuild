## Why

An Update's new page already draws the apps, the settings, the Debug settings and the app icons the page before it knew, but
its Output and Input said Refreshing in place of their values until the new panel answered. Around the restart the page still
read the old panel in two ways: a plugin change notice read the run settings, Debug presets and navigation from the panel that
ran the code from before the Update, and a restart that waited for a running app, or failed, left the apps and plugins as last
read until the page was reloaded.

## What Changes

- The page before an Update's restart also hands over the screens and the plugins it knew. The new page draws Output and Input
  with their values, disabled and with Refreshing beside them, until the new panel has answered its screens and plugins. The
  screens read does not wait for the new panel's plugin discovery, so it starts at once on that page.
- The dropdown gains a state for a list read again over one known before: the value stays and the word shows beside it.
- While an Update holds the page's reads, a plugin change notice waits as the apps and plugin reads do and is handled once
  when they go again.
- A restart that waits for a running app, or fails, lets the held reads go: the page reads the panel that still answers.
  When the restart then goes ahead, the reads hold again.
- The control-panel requirement for an Update's new page names the Debug settings, app icons, Output and Input and plugins.

## Impact

Affects the Apps page's Update hand-off, its reads of the panel during an Update and its restart, the Output and Input
dropdowns on the new page, and the design system's dropdown.
