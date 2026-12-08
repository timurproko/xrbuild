## Why

After the control panel live updates merged, daily use showed more rough edges, mostly around publishing: a publish
could end without a visible result, Localhost needed a certificate and stopped serving after a panel restart, release
actions could act on a stale list, busy buttons lost their labels, and app cards, icons and Settings tabs disagreed
with the shared look or with the Input list.

## What Changes

- A publish ends in its job dialog: the version that is live and its address, or the reason and Retry.
- Localhost publishes over loopback http with no certificate, and serves the live version again after a panel
  restart, or says calmly why it cannot.
- Publish, Activate and Delete act on the release list as it is now; a refused action says why in a toast; a publisher
  status problem is a calm note, never a red failure.
- A busy action keeps its label, disabled, with one spinner after its row; the version fields keep their spinners.
- The host Rebuild's receipt survives a reader holding it for a moment.
- A disabled switch keeps the default cursor, as a disabled slider does.
- The generated default app icon has a transparent background.
- An app card's publication tag reads Live, or its work (Publishing…), as a shared chip centred in the card.
- Settings has no Hands section where the platform cannot run the preset's hands.
- The first tools check shows the busy Checking… button and its spinner, without a separate hint line.
- The status bar shows Rebuild before Restart when both are pending.
- A tab locked until rebuild shows the Settings sections it shows unlocked.
- The Publish tab lists every publisher where the app is live, in place of the address in the project header.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: publishing results, Localhost publishing, release actions, busy actions, the host Rebuild receipt,
  switch cursor, default icons, app card tags, the Hands section, the first tools check, the status bar's order,
  locked tabs' Settings, the Publish tab's Live list with its row Unpublish, a version's menu, and addresses that end
  their message.

## Impact

Control panel page and server (`packages/control-panel`), the WebXR publisher plugin
(`embedded/plugins/publisher-webxr`) and the default icon renderer (`packages/app-icon`). The audited setup resources
and the reviewed producer fingerprint are re-pinned with review notes.
