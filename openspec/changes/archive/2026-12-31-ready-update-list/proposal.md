# Proposal

## Why

The status bar's **Update** appeared as soon as a lightweight check saw new commits, but the list its dialog shows was read only after the click. Every click on Update therefore opened "Checking for updates" first, and the list came seconds later.

## What Changes

- When the passive check finds new commits, the panel reads the list Update opens before it shows Update. Update appears only once that list is read.
- A click on Update opens that list at once, with no checking step, over the time of the read. The dialog then reads origin again quietly and redraws the list from that read; a read that fails leaves the list as it was.
- A newer commit found while Update already shows is read in the background. Until then Update keeps its offer and opens the list it has.
- A failed early read keeps Update hidden, shows no notice and is tried again by itself after 30 seconds, then after twice the last wait, up to five minutes.
- After an Update that moved a checkout, an offer for a checkout the Update did not bring up to date stays hidden until the check that follows reads its list again. An Update that moved nothing keeps its offers and their list.
- The conflict dialog's replan waits for a background list read to stop, as both fetch the same ref.
- Closing the dialog while it reads origin leaves no error in the panel log; a read that fails is still logged.
- The dialog's Update button loses its tooltip.
- Update opened with no list read, from a maintenance link, still checks first. Update still applies exactly the commits on the list shown and fetches again before it does.

## Capabilities

### Modified Capabilities

- `control-panel`: when Update shows in the status bar and what its dialog opens on.

## Impact

Passive discovery (`remote-updates.ts`), the Update feature's list read (`features/update/service.ts`, its contracts), their wiring in `panel.ts`, the development snapshot in `server.ts`, the Update routes (`features/update/routes.ts`), the Update dialog's controller and its view type (`rebuild-dialog.ts`, `rebuild-dialog-types.ts`), README and the Update tests.
