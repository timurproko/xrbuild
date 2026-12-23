## Context

`core.machine` is sampled once a second on the host's MachineTopic thread while a client watches it, through a `CounterSource` whose Windows implementation reads the system's counters. Debug values must be scalars, and the host checks a sample's value types, not that its keys are declared fields. The card library draws the Machine card for the Debug page, the app card and the overlay alike.

## Goals / Non-Goals

**Goals:** each local drive's used and total space on the Machine card, read without blocking the page and without new dependencies.

**Non-goals:** drive activity or speed, per-folder sizes, warnings for a nearly full drive, network or removable drives, other operating systems.

## Decisions

- **Flat keys, not declared fields.** A drive becomes `drive<Letter>Used` and `drive<Letter>Total` in bytes. The declaration is sent once and cannot know which drives will be read, so the keys stay out of it; the card reads every pair a sample carries and lists them in letter order.
- **Fixed drives with a letter.** `GetLogicalDrives` and `GetDriveTypeW` keep `DRIVE_FIXED` roots; `GetDiskFreeSpaceExW` gives total and free space, and used is total minus free, as File Explorer shows it. A drive that cannot be read is left out rather than shown empty. The thread's error mode is set to fail critical errors so a drive without its medium never raises the system's "no disk" dialog.
- **Each volume once.** An alias letter would repeat another drive's numbers. A letter whose DOS device is a `\??\` path is a `subst` of a folder (`subst P: D:\` names `\??\D:`, where a volume's letter names `\Device\HarddiskVolume1`). A letter whose volume (`GetVolumeNameForVolumeMountPointW`) lists another drive letter as its first mount point (`GetVolumePathNamesForVolumeNameW`) is a second name for that volume. Both are skipped, and a volume with no letter of its own is still listed only once, under the first letter that reaches it. The choice is a pure function of each letter's reported device, volume and the volume's own letter, so host-tests checks it with the readings of a PC where `P:` is a `subst` of `D:`.
- **Same thread, same rate.** The reader runs inside the existing sample on the sampler thread, so the page never waits for it. A failure to list the drives at all is logged once like the other counters; the sample then has no drive keys.
- **Neutral rows outside the history.** Drive space changes slowly, so drives have no trace in the shared graph and their bars use the muted color, apart from the four load colors.
- **Rows survive a stop.** The card is remounted when the app stops and its declaration falls back to the library's copy, so the card library keeps the last drive letters for the page and the new card starts with those rows showing `--`. A sample without a drive's keys removes its row.

## Risks / Trade-offs

- A PC with many fixed drives makes the Machine card taller; the rows stay one line each.
- A drive mounted only in a folder, without a letter, is not listed.
