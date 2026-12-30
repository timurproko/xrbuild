## Why

Build shows its package mode as a dropdown on Headset but as an Embedded checkbox on Desktop and Station, so the same choice looks and works differently by platform. The app card's Run, Build and Publish tabs also snap to the new height, while every other tabbed card eases as the shared tab-block motion requires.

## What Changes

- Show the Build package mode on every platform that offers a choice (Desktop, Station, Headset) in the pill dropdown Headset already uses, with Embedded first and Published second.
- Keep the stored setting and both build paths: absent means Embedded, the previous unchecked value means Published, each platform keeps its own choice, and a published-only target still offers none.
- Let the shared tab handler ease the app card on Run, Build and Publish switches, as it does for the Runtime and App cards, instead of easing only the column below it.

## Capabilities

### Modified Capabilities

- `platform-targets`: The Build content choice is the same dropdown on every platform that offers one.
- `control-panel`: The save, hover and busy rules name the package mode dropdown instead of the Embedded checkbox, and the shared tab motion names the app card's tabs.

## Impact

The control panel's Build row, its tab strip, the Design gallery samples and their browser coverage change. The package settings schema, publication checks, target inputs and artifacts do not change.
