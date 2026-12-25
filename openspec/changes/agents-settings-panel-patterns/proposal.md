## Why

The Agents settings page drew its own controls instead of the panel's settings fields. Key storage was a full-width dropdown that put each store's long note inside the list, so the selected store was cut off and, in the open list, Cloudflare wrapped one letter per line. The Cloudflare account sat in a large box with a red Unavailable heading, the person was asked for an OAuth client id, Add provider was a full-width dropdown and an empty list showed a "No providers yet." line.

## What Changes

- Store keys in is a one-column settings dropdown that names each store in a word; the chosen store's note is the hint under it.
- The account and each API key show a status pill (grey until ready, green once signed in or saved) beside normal buttons, with any detail as a hint under them.
- Add provider is a one-column dropdown with no line under it when no provider is added. While the page loads, its fields stay drawn and the dropdowns say Refreshing.
- Cloudflare sign-in uses an OAuth client id that ships with XR Build. The OAuth client id field is gone and no request can set one. A build that ships without one shows the store as unavailable with one hint line saying why.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agents`: the settings page uses the panel's settings fields, and the cloud key store uses XR Build's own OAuth client.

## Impact

The Agents section of the control panel (`ui/features/plugins/agents/agents-section.tsx`, `ui/pages/style.css`) and the Agents plugin's Cloudflare store and storage settings (`embedded/plugins/agents/src/stores/cloudflare.mjs`, `embedded/plugins/agents/src/service.mjs`). The panel contract is unchanged. Registering XR Build's Cloudflare OAuth client and filling in its id is separate work; until then Cloudflare sign-in stays unavailable.
