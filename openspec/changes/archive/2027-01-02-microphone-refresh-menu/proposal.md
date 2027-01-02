## Why

People saw Voice Assistant's Microphone list hold System default alone and read it as the microphones not being found.
The list had no way to ask again for the microphone names or read the devices again, other than opening it. With Headset
chosen it offered System default alone and never asked, because a headset run listens with the headset's own microphone,
yet nothing said so; a microphone saved for the computer even showed as not connected there, with a warning dot.

The maintainer's request approved this plan: a context menu on the list with one item, Refresh, that asks the browser so
the microphones fill in, and on Headset the headset's own microphone shown in a disabled list.

## What Changes

- Right-clicking a microphone list, or its context-menu key or Shift+F10, opens the panel's menu with Refresh. While the
  names are hidden and the browser may still ask, also after the person closed its question, Refresh asks for the
  microphone and then reads the list; once the names show it only reads the list again. After a refusal the browser asks
  no more, so Refresh only reads again and the line about the address bar stays. The list shows Refreshing meanwhile.
- With Headset chosen the list shows Headset microphone, disabled, with no line, warning dot or Refresh, and never asks.
  The microphone saved for the computer stays saved for Desktop and Browser.
- The first opening with Desktop and with Browser keeps asking and filling the list, now also checked in Chrome itself.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: the device list's Refresh menu and its Headset state.

## Impact

The panel's library settings (`audio-inputs.ts`, `settings-models.js`), the Apps page's menus (`menus.js`,
`page-menus.tsx`, `pages/index.html`), the documentation of device lists and the headset voice check's wording. Saved
values, the settings route and the apps that read the setting are unchanged.
