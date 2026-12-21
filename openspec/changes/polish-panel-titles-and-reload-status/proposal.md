## Why

When Hands is moved above Runtime, expanding the settings card puts Runtime above the Hands fields and leaves the Runtime fields unlabeled. The status bar also offers an inline Restart badge even though browser assets generally reload without a manual action.

## What changes

- Use the first visible section's tab label as the expanded card title and label each later section, including Runtime.
- Remove the inline Restart badge, keep Reloading... during the swap, and put the existing manual Restart under More when needed.

## Capabilities

### Modified Capabilities

- `control-panel`: Label expanded settings in visual order and separate reload progress from manual maintenance.

## Impact

Affects the shared settings card in Run, Publish and Build and the shared status bar. Saved settings, ordering keys, and restart and reload operations are unchanged.
