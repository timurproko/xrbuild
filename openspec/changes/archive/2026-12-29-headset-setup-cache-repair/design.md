## Context

The split immersive-launch release already records the helper version in the Packaging library installation receipt after a successful warm-up. The same receipt in older workspaces identifies the library but lacks that version. Build and Setup verify the cached helper separately from the library.

## Goals / Non-Goals

- Make the stale managed cache actionable through the existing Packaging library row.
- Repair a corrupt, regular managed helper through its existing license-gated step without deleting links or relying on manual file edits.
- Do not change packaging mode, immersive launch, custom toolchain verification, development launcher, device behavior, or signing.

## Decisions

- Identify the managed cache from the installed library receipt and the matching configured managed toolchain/cache locations. Compare the receipt's helper version with the existing pin. A custom toolchain is not stale just because it has no managed receipt. A cache already warmed by the immersive-launch release remains Ready.
- Reuse the Packaging library row, license checkbox, Install action and warm-up. With a verified helper, the row explains that its offline cache needs an update and offers Install. Without one, the row continues to direct the person to the helper first. Refreshing status does not install anything; a successful explicit refresh records the cache as current.
- Enable replacement only from the acknowledged Headset Setup helper step, not from Build or XR Build Dev. Check the managed path and refuse a linked ancestor or a non-regular or multiply linked destination. Verify the staged download against the same pin and recheck ownership immediately before promotion. Replace the old file without an unlink-first step; failed verification or cancellation before promotion keeps it intact. Reuse an already verified file without downloading.
- Keep the Build helper check cache-only. Update guidance to point to Setup and update the packager's manual accordingly.

## Risks / Trade-offs

- Reusing the managed library step can download packages and warm Gradle again, but only after explicit license acceptance. It does not repair arbitrary hand-made caches.
- Filesystem checks cover pre-existing unsafe paths and changes detected before promotion; the installer is not an OS sandbox against processes with the same user's access.
- Verify Setup status and installation with disposable workspaces and pinned fixtures. Capture the existing checklist on both sides of the change. No real helper download, device, publication, or signing identity is needed for this follow-up's checks.
