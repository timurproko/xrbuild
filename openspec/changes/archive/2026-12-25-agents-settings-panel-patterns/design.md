## Context

Settings pages lay fields out two to a row in `.settings-card-fields`, with a short hint under each field (Theme on Apps, the Hands provider fields, the Azure subscription). Statuses are `Badge` pills, and adding an item from a list uses a momentary `Select` (the Hands page's Add layer). A publish destination (WebXR's Localhost and Production, Azure) is a `settings-destination` section: a heading with one help line, a chip and a switch right of it, a divider above, and its fields while the switch is on. Builds, Jobs and Live list things as `Item` rows. A question is an `ask` dialog. The Agents section used none of these.

## Decisions

- **Settings fields, two to a row.** Store keys in and Account share one `.settings-card-fields` row; Add provider sits in its own row so it is one column wide. The dropdown passes only labels, and the selected store's `note` becomes the field's hint.
- **Status pill and buttons.** An account and an API key are a field holding a `Badge` and normal `Button`s on one line as tall as a dropdown. The pill is neutral until ready and ok once signed in or saved; a key whose last test failed shows an err pill. Why a store is unavailable is a hint; a failed sign-in is an error line. An account name is shown as written, not through the hint's sentence styling, so an address keeps its case.
- **Sections, not boxes.** Key storage, Providers, each provider and Packaged apps are `settings-destination` sections separated by `xrb-section-divider`. A provider's head holds its Ready or Not configured chip, the switch that lets apps use it and Remove; there is no collapse, since the switch already folds the section.
- **The relay is a field.** Its state is a status field (pill, one button, hint) leading the grid of the settings it follows. The button is Set up relay, Allow relay permissions or Remove relay; while Key storage is not a signed-in Cloudflare the Set up relay button stays, off, under a hint naming the step that comes first. The address is the hint once the relay exists.
- **Devices are list rows.** A device is an `Item` row with a toned stripe, its name, one mono detail line, a pill and small buttons. A refused device is quiet: a grey stripe and an outlined pill. The Devices heading counts them and shows only once there is one.
- **The key dialog is an ask dialog.** It uses `dialog.xrb-dialog.ask` with the shared `Dialog` composite; the page keeps one stylesheet rule, the row of the key input and its Show button.
- **No placeholder states.** The section draws its fields before the first answer arrives; the dropdowns show Refreshing until then, and nothing shows when no provider is added.
- **Built-in OAuth client.** `CLOUDFLARE_DEFAULTS.clientId` is the client id XR Build ships. It is the id of the public client registered for XR Build; a build with an empty id shows sign-in as unavailable. The id, like the issuer and callback port, is replaced only through the `endpoints` test seam. `storage/update` accepts only fields the selected store declares, and Cloudflare declares none.

## Risks / Trade-offs

- Sign-in always uses the built-in client, so someone who wants their own OAuth client has no setting for it.
- A client id saved by an earlier build stays in the settings file unused.
