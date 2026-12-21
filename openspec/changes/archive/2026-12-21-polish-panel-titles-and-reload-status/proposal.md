## Why

When Hands is moved above Runtime, expanding the settings card puts Runtime above the Hands fields and leaves the Runtime fields unlabeled. The status bar also offers an inline Restart badge even though browser assets generally reload without a manual action. In the Hands adjustments dialog, the Presets icon can open a menu before presets are available.

## What changes

- Use the first visible section's tab label as the expanded card title and label each later section, including Runtime.
- Remove the inline Restart badge, keep Reloading... during the swap, and put the existing manual Restart under More when needed.
- Disable the Hands dialog's Presets icon during its first list request, then enable it once presets are ready unless the app is running.
- Put Off before Auto in the Render Anti-aliasing menu so the two common choices lead the list.
- Align the Build Embedded checkbox to the right like Run’s Dev server.
- Show Off, Off and 100% when Render values are unknown.
- Label the app settings card App in both expanded and compact views.

## Capabilities

### Modified Capabilities

- `control-panel`: Label expanded settings in visual order, separate reload progress from manual maintenance, show Render choices and their defaults, and align the Build checkbox.
- `hands-module`: Keep the app's Hands presets menu closed during its first list request.

## Impact

Affects the shared settings card in Run, Publish and Build, the shared status bar, and the Presets icon in the app's Hands dialog. Saved settings, ordering keys, and restart and reload operations are unchanged.
