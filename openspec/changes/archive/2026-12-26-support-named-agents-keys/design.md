## Context

Agents stores at most one key per provider. The plugin state holds `providers[].key`; the cloud store records one secret and one gateway provider configuration per provider under the alias `default`; This PC keeps one credential per provider. The app AI tab shows that key read-only, and calls, the app route and the packaged-app relay name only a provider.

The gateway selects among several stored keys for one provider by the configuration's alias, sent in the `cf-aig-byok-alias` request header on the provider passthrough routes that both the panel and the relay already use. The unified endpoints accept only the default alias, so the design keeps the passthrough routes.

## Decisions

### A key has a stable id that is also its gateway alias

Each saved key is `{ id, name, testedAt?, problem?, createdAt? }` in `providers[].keys`, in the order added. A new key's id is `k` followed by eight random hex digits and is never reused, so an app's saved choice cannot silently come to mean a later key. The key saved by the single-key version keeps the id `default`, which is already its alias, its secret and its This PC credential; loading the old state moves `key` into `keys` and the cloud record from `secrets[provider]` to `secrets["provider:default"]` without any cloud request.

In the cloud store each key has its own secret, named by the person as today, with the comment `XR Build`, and its own provider configuration with `alias` set to the key's id. The provider's first configuration is created with `default_config: true`, so a request without the alias header still reaches the provider's first key. On This PC the `default` key keeps its credential name and other keys add `/<id>` to it.

Key names are unique among all saved keys, because the cloud store's secret names are unique across providers. The plugin refuses a duplicate before testing the key.

### The provider's first key is its default

The first key in `providers[].keys` is the provider's default. Deleting it makes the next key the default. A call that names no key, a panel feature, and an app that chose Provider default use the default key. The Saved keys table marks the default row "Provider default" when the provider has more than one key. There is no separate "make default" action.

### Every call names its key

`AiChatCall` and `AiImageCall` take an optional `key`. The plugin resolves it to a saved key of the provider; an absent `key` means the default key. A `key` that is not saved is refused with status 409 before any provider request, and the plugin never substitutes another key. Through the cloud store the route always sends `cf-aig-byok-alias` with the key's id; on This PC the route reads that key's credential. Usage is counted per provider and per key each month; the provider's monthly tokens stay the sum.

Reconciliation, repair on save, deletion, the move from This PC and leaving the cloud store work per key, with the existing rules: a record is kept until the account confirms its delete, only a confirmed missing resource invalidates a key, and a stopped move resends only keys not yet moved.

### The app's key choice

`run-ai.json` gains `key`: the empty string for Provider default, or a key id. Settings saved before this change read as Provider default. Choosing another provider resets the key to Provider default and the model to the provider's default model.

The AI tab draws Provider key as a `SelectField` with `Provider default (<default key name>)` first, then each key by name. A saved id that the provider no longer offers stays selected as `Deleted key (not available)`, the pattern the Hands preset field uses, with an error under the field until another key is chosen. The app route refuses such a call with 409 and the reason "The key chosen for this app is no longer saved. Choose another key in its AI settings". A Build or Publish leaves AI out of the package and writes that reason to its log, as it does for a missing provider.

### The relay routes the same choice

The relay's app configuration gains `key`, the app's saved choice, synced at Build and Publish as provider and model are today. A package still carries only the relay address and the app id.

The panel also sends the relay the list of saved key ids per provider (`PUT /admin/keys`), never a key value, whenever Settings > Agents reads its state, after a key is saved or deleted, and before an app is synced. For each call the relay uses the app's key, or the provider's first listed key for Provider default, and sends it as `cf-aig-byok-alias`. An app whose chosen key is not in the list is refused with 409 and "The key chosen for this app was deleted. Choose another key in its AI settings, then build or publish it again", without forwarding the call.

The relay reports its code version in its admin state; a relay set up before this change reports none. When Settings > Agents finds an older relay it uploads the current code to the same Worker with `keep_bindings: ["secret_text"]`, so the gateway token, the admin token, the Durable Object and its devices stay. It tries once per panel session and shows a failure under Packaged apps. Until the relay is current, syncing an app that chose a named key is refused, so an older relay never sends that app's calls with the default key.

### A popover menu stays open on its own click

The Apps page script that closes every menu on a click outside a menu also runs on the Settings page, and the design system's popover button is not inside its menu, so the click that opened a saved key's menu hid it again. Popover menus already close themselves on an outside press and Escape, so the page-wide close skips them, as it skips the presets menus.

## Risks and trade-offs

- The relay update writes to the person's existing Worker without a new consent. It changes no price and creates nothing new; the setup consent already covered the Worker.
- Packages follow a changed key choice only after the next Build or Publish, like provider and model today. A deleted named key therefore stops a built package until the app chooses another key and is built again; Provider default follows the provider's next key at once.
- The secret name stays the person's key name; the gateway finds keys by the configuration's secret id, not by name.

## Verification

Use the plugin's stand-in cloud account, stand-in provider and local relay, and the panel's browser fixtures in Chrome. Cover: two keys for one provider create two secrets and two configurations with distinct aliases; deleting one leaves the other; a call naming a key sends its alias; a missing chosen key is refused before any provider request; old single-key state keeps working with no cloud write; the relay routes the app's key, refuses a deleted one and is updated in place keeping its secrets; the Agents page and the AI tab draw the rows, Add key, the key choice and the not-available state. Keep matched before and after captures of Settings > Agents and the AI tab.
