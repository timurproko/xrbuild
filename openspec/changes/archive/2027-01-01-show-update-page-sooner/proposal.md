## Why

After an Update, the new XR Build page took 16 to 39 seconds to show, and the restart itself 9 to 18 seconds. Every check of
whether the application components are ready hashed every installed component and source again, several times at once, and
the page waited for the slowest read (the host notice) that only feeds the Rebuild needed state. A page that the restart
reloaded also dropped the console drawer to Logs while the plugin tab it showed, such as Recordings, was still loading, and
after an app's platform plugin was removed the selected-tab underline could stay under another tab.

## What Changes

- The Update hand-off waits for the packages and a fresh plugin list, not for the host read. Restarting still stays up until
  plugins, tabs and platforms are loaded.
- Application component readiness is worked out once and shared: sources are hashed again only when a walk of file sizes and
  modification times moves, an installed generation is kept until the components are rebuilt, and concurrent asks share one run.
- A page reloaded during a restart keeps the console drawer on the plugin tab it showed: the tab is disabled and says Refreshing.
- The selected-tab underline follows the selected tab when tabs are added, removed or re-rendered.

## Impact

Affects the Update hand-off of the Apps page, the server's component readiness, the console drawer and the shared tab strip.
