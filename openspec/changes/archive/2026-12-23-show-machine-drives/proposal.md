## Why

The Machine card shows CPU, GPU, RAM and VRAM, but not how full the PC's drives are. It should also show each local drive the way it shows memory: a bar with its used and total space.

## What Changes

- The host's `core.machine` sample carries the used and total space of each local drive (`driveCUsed`, `driveCTotal`, `driveDUsed`, ...), read with the other figures once a second on the host's sampling thread while the topic is watched.
- Local drives are the fixed drives with a letter: internal disks and most external ones. Each volume is listed once, under its own letter: an alias letter, such as a `subst` of another drive or a second letter for the same volume, is left out. Removable, optical and network drives are left out too, and so is a fixed drive that cannot be read, such as a locked encrypted one.
- The Machine card shows one meter per drive under VRAM, labelled `C:`, `D:`, ..., with its value as used / total, such as `323.7 GB / 952.4 GB`. The bars are neutral grey and the drives have no history trace.
- While no app runs the drive rows stay in place with `--`, as the other meters do; a drive the host no longer reads loses its row.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: the machine topic also publishes the local drives' used and total space, and the Machine card shows a meter per drive.

## Impact

The native host (`machine_topics.{h,cpp}`, a new `machine_drives_win.cpp`, `machine_counters_win.{h,cpp}`, `CMakeLists.txt`, host-tests) and the shared card library (`embedded/plugins/debug/browser/cards.mjs`), so the Debug page, the app card and the in-app overlay all show the rows. The drive keys are not declared fields, which the channel already allows. No new library, permission or setting.
