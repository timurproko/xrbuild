## Why

Agents shows a saved key as usable after its secret or gateway configuration is deleted outside the panel. Its saved-key actions also sit inline with the provider's settings, with no way to delete only the key from that row.

## What changes

- Use the selected cloud account to confirm that each Agents-managed key still has a secret and a gateway configuration. Refresh the state when Settings > Agents reads it and check the affected key after a gateway call fails.
- Show a table directly below Add provider with Name, Provider, Date, Tokens and Status. Match the Cloudflare secret name and put Test, Replace and Delete in each row's three-dot menu. Keep the provider and its preferences when deleting its key.
- Put the Packaged apps relay status and switch in the section header. Use the existing permissions, price consent and removal flows. Show devices in a matching table with state-specific actions in their row menus.
- Use a full-size storage selector and put the selected store and its sign-in controls below it. Hide Providers and Packaged apps until a store is selected.
- Simplify the Add key and Replace dialog, and use XR Build's status-card style for the standalone Cloudflare sign-in result.

## Capabilities

### Modified Capabilities

- `agents`: Reconcile saved keys, streamline Key storage and Packaged apps, and present key and device actions in tables.
- `control-panel`: keep the app AI readout visible when unconfigured, with the existing Configure action and reload behavior.

## Impact

- The Agents cloud store and service, the panel's Agents UI, and their targeted tests.
- No account-wide import, new permissions, package or relay protocol changes, or local copy of a cloud key value.
