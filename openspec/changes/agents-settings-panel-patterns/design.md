## Context

Settings pages lay fields out two to a row in `.settings-card-fields`, with a short hint under each field (Theme on Apps, the Hands provider fields, the Azure subscription). Statuses are `Badge` pills, and adding an item from a list uses a momentary `Select` (the Hands page's Add layer). The Agents section used none of these.

## Decisions

- **Settings fields, two to a row.** Store keys in and Account share one `.settings-card-fields` row; Add provider sits in its own row so it is one column wide. The dropdown passes only labels, and the selected store's `note` becomes the field's hint.
- **Status pill and buttons.** An account and an API key are a field holding a `Badge` and normal `Button`s on one line as tall as a dropdown. The pill is neutral until ready and ok once signed in or saved; a key whose last test failed shows an err pill. Why a store is unavailable is a hint; a failed sign-in is an error line. An account name is shown as written, not through the hint's sentence styling, so an address keeps its case.
- **No placeholder states.** The section draws its fields before the first answer arrives; the dropdowns show Refreshing until then, and nothing shows when no provider is added.
- **Built-in OAuth client.** `CLOUDFLARE_DEFAULTS.clientId` is the client id XR Build ships. It is empty until the maintainer registers the client; empty means sign-in is unavailable. The id, like the issuer and callback port, is set only through the `endpoints` test seam. `storage/update` accepts only fields the selected store declares, and Cloudflare declares none.

## Risks / Trade-offs

- Until the OAuth client is registered and its id filled in, nobody can sign in to Cloudflare; This PC keeps working.
- A client id saved by an earlier build stays in the settings file unused.
