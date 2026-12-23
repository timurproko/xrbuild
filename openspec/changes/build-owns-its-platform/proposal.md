# Proposal

## Why

Run and Build shared one platform choice: Browser on Run was Station on Build. With Station chosen on Build the app's Run platform became Browser, so the Runtime card showed Browser's tabs and no Debug overlay, and a Station build packaged Browser's values. The person could not turn the overlay on for a Station package.

## What Changes

- Build has its own platform, the app's saved build target. Choosing Station, Desktop or Headset on Build saves that target and leaves the Run platform alone. Choosing a platform on Run leaves the build target alone.
- Build and Export package the saved values of the platform the build target runs as: Station and Desktop take Desktop's, Headset takes Headset's. The panel reads them from a Build view of the app's Run settings that has its own receipt.
- On Build the Runtime card shows and edits those values, so Station or Desktop shows Debug, Render, Hands and Mouse and an edit reaches the package, the Debug overlay included. Run and Publish show the Run platform's values as before.

People who chose Browser on Run and Station on Build now keep both. Nothing about Run, Publish or the slot order changes.

## Capabilities

### Modified Capabilities

- `platform-targets`: Run and Build choose their platform separately, and lower Settings follows the tab.

## Impact

`packages/control-panel` server admission (`run-operation-snapshot.ts`, `run-settings-api.ts`), the page's platform state and Run settings stores, and the platform tests that assumed one shared slot.
