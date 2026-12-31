## Why

More > Restart is greyed out while the panel is up to date, so a person cannot restart it when something goes wrong that
the panel does not see as broken, such as a launch that never gets past starting. Rebuild in the same menu is available
whenever nothing blocks it; Restart should behave the same way.

## What Changes

- Restart in More stays available when nothing needs it, with the hover text Restart the panel, on every panel page.
- It is unavailable only while something really blocks it: an Update, a Rebuild, desktop setup, an install, a
  publication, a started app or a Debug test, each with its reason.
- A launch still starting or stopping no longer blocks Restart; choosing it stops that launch cleanly and restarts.
  Rebuild still waits for an app in any phase.
- Update is unchanged.

## Impact

Affects the status bar's More menu and the console's run state it reads. The panel's restart route already restarts an
up-to-date panel and stops a busy host cleanly when the person confirms, so no server change is needed.
