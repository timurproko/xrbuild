## Why

The Headset, WebXR and Station plugins disappeared from Plugins and Run whenever XR Build's own sources had changed, or a
rebuild was running, failed or cancelled, although the last build still worked. Since components rebuild in the
background while the panel is idle, this window opened after every source change.

## What changes

- While application components are out of date, being rebuilt, or failed or cancelled, the panel keeps listing and
  using the last good built copy: plugin list, names, platforms, settings and status stay as they were.
- A new copy replaces it in one step, only when complete, with no moment of an empty list.
- After a panel restart the last valid built copy on disk is used; with none, the Rebuild hint stays and a rebuild starts by itself only for the product's own receipt, after any other producer has released its lock, and never over damaged or foreign state, which is preserved.
- Out of date alone never marks or hides a plugin. Only invalid, conflicting, crashed or missing files do, and one
  broken plugin leaves the others listed.
- Build, Publish and Run still refuse outdated code and wait for, or start, a rebuild.
