# Design

## Capture paths

Each platform captures where its picture already exists, so no path draws the app a second time.

- Browser: Chromium and Edge open with `--remote-debugging-pipe` on two inherited handles, so no port listens. The panel asks the page for a PNG. Firefox has no pipe and no capture.
- Desktop and Station: the native host saves the page it presented through a new `c<id>,<path>` stdin command and answers `@screenshot`. A Station capture is both eyes side by side; the record says `sbs`.
- Headset: the Quest capture service is started over adb, the new JPEG is pulled once its size is stable, and only that file is removed from the headset.

## Storage

`<workspace>/screenshots/<app>/<id>.png|jpg` with `<id>.json` beside it, and a `.gitignore` containing `*` in the folder. A headset capture shows the person's room, so it must not be committed by accident.

## Panel

The panel mounts through the same extension host a plugin gets, as a core feature, so the Panels checkbox, the drawer tab and the run bar slot follow the existing rules. The camera slot is hidden while the tab is unchecked.
