## Why

The Agents settings page drew its own controls instead of the panel's settings fields. Key storage was a full-width dropdown that put each store's long note inside the list, so the selected store was cut off and, in the open list, Cloudflare wrapped one letter per line. The Cloudflare account sat in a large box with a red Unavailable heading, the person was asked for an OAuth client id, Add provider was a full-width dropdown and an empty list showed a "No providers yet." line. Each provider was a collapsible box of its own, the relay of packaged apps was another bordered box with a paragraph and a primary button, its device list had rows of its own, and the key dialog had its own layout.

## What Changes

- Store keys in is a one-column settings dropdown that names each store in a word; the chosen store's note is the hint under it.
- The account and each API key show a status pill (grey until ready, green once signed in or saved) beside normal buttons, with any detail as a hint under them.
- Add provider is a one-column dropdown with no line under it when no provider is added. While the page loads, its fields stay drawn and the dropdowns say Refreshing.
- Key storage, Providers, each added provider and Packaged apps are settings sections under a heading, with a divider between them, as a publish destination is drawn. A provider's section carries its Ready chip, its switch and Remove; its key and models show while the switch is on.
- The relay is a Relay field with a status pill, one normal button and a short hint, beside the settings it follows. Before it can be set up the button stays in place, off, and the hint names the step that comes first. Devices are list rows as Builds and Jobs draw them, shown once a device registered.
- The key dialog is the app's ask dialog: title, one line on what happens to the key, the input and two buttons.
- A provider with a saved key and no model chosen says Choose a model instead of showing an empty dropdown.
- Cloudflare sign-in uses an OAuth client id that ships with XR Build. The OAuth client id field is gone and no request can set one. A build that ships without one shows the store as unavailable with one hint line saying why.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agents`: the settings page uses the panel's settings fields, and the cloud key store uses XR Build's own OAuth client.

## Impact

The Agents section of the control panel (`ui/features/plugins/agents/agents-section.tsx`, `ui/features/plugins/agents/key-dialog.tsx`, `ui/pages/style.css`, which loses the page's own layout rules) and the Agents plugin's Cloudflare store and storage settings (`embedded/plugins/agents/src/stores/cloudflare.mjs`, `embedded/plugins/agents/src/service.mjs`). The panel contract is unchanged. Registering XR Build's Cloudflare OAuth client and filling in its id is separate work; until then Cloudflare sign-in stays unavailable.
