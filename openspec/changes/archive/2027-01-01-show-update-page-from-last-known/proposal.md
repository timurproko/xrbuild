## Why

After an Update, the new XR Build page waited for the new panel's first reads of the apps, the selected app's Run and Build
views and the plugin list. Those reads wait for the new panel's first plugin discovery, which takes seconds after a restart, so
most of the time between the Update and the new page was spent with the old page in view. While it waited, the old page could
also show an app as broken: the panel that still answered ran the code from before the Update and read the updated manifest
with it.

## What Changes

- Before an Update's restart reloads the Apps page, the page keeps what it shows: the apps, the run, the packages and the
  selected app's Run and Build views. The new page draws from these at once and shows, while its own reads run.
- Until the new panel has answered the apps and the plugin list, Start, Build and Publish are disabled and say Refreshing;
  Restarting stays up and Rebuild stays blocked by the restart.
- From the start of an Update until the restart, the page keeps the apps it last read: a change notice then reads nothing
  from the panel that still runs the code from before the Update. An Update that failed, was cancelled or needs no restart
  lets the page read the apps again.

## Impact

Affects the Apps page's Update hand-off, its project list reloads during an Update, the run control and the Build and Publish
actions while the new page shows last known values.
