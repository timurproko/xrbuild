## Why

The Microphone setting of Voice Assistant listed only System default and an extra item, Show microphone names…, because
the browser hides microphone names until a page may use the microphone. People expected the connected microphones in the
list and did not see why they had to pick an item to get them. The names it did show carried the kind of device and a USB
code around the part that tells microphones apart, such as `Microphone (Elgato Wave:3 MK.2) (0fd9:00ca)`.

## What Changes

- The Show microphone names… item is gone. While names are hidden, the person's opening of the dropdown, by pointer or
  keyboard, asks the browser for the microphone at that moment; once allowed, the open list fills with the names without
  closing. The microphone is closed as soon as the names are read. Loading the page never asks.
- A question the person closed is asked again at the next opening; a refused one is not. Either way System default stays
  usable and a line under the dropdown says why no names are listed and how to allow them.
- Each microphone shows the name in its first brackets; a name without brackets shows whole, and names that would read the
  same show whole. The saved value still holds the full name.
- Reading the microphones again, after a change of devices or of the page's permission, keeps the list drawn and open;
  only the first reading shows Refreshing.
- A design-system dropdown whose options change while its list is open shows the new options at once.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: the device list's names, how it asks for them, and what it says when it may not.

## Impact

The panel's library settings (`audio-inputs.ts`, `settings-models.js`, `save-settings.js`), a new shared display-name
model, and the design system's dropdown (`enhancers/dropdown.js`, `components/select.tsx`). Saved values, the settings
route and the apps that read the setting are unchanged.
