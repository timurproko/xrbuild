## Decisions

### Cloud metadata decides, local identifiers only locate

Check the tracked secret and gateway configuration with the existing signed-in account and metadata endpoints. Check the affected provider again on a gateway failure that could indicate a missing key, without retrying the original AI request. Invalidate only confirmed missing resources, not authorization errors, throttling or outages. Keep a surviving resource's identifier for repair or deletion rather than discarding it. Refresh performs no remote writes, and state updates must not overwrite an overlapping save or removal. Preserve provider settings, user model choices, usage and keys still on This PC during a move.

Before writing a provider-accepted replacement, check the tracked pair again so a deletion since the last refresh cannot force a PATCH to a missing secret. Create a fresh secret if it is gone and repair the missing or dangling gateway configuration. Reuse an existing secret if only the gateway configuration is missing. Keep deletion idempotent and do not clear a live resource's record before the remote delete is confirmed. New provider secrets use `XR Build` as their Cloudflare comment. Do not rewrite existing comments just to relabel them. No new scopes, unrelated key discovery or key values in panel state.

### Put key actions in one table above provider settings

In Providers, place the saved-key table directly after Add provider and before individual provider settings, under a counted Saved keys heading. Use Name, Provider, Date, Tokens and Status in that order, then an accessible three-dot actions button. For Cloudflare use the exact Secrets Store name in Name and the secret creation date in Date. Do not invent a creation date. For a legacy key with no recorded name, show the provider key label until metadata is available. Keep the existing last-tested detail under the name, monthly token count in Tokens, and plain text in Status. Use the panel's Builds and Jobs row pattern for alignment and shared Popover and MenuItem. Use one semantic table layout for both Saved keys and Devices. Do not copy the cloud dashboard's columns, appearance, or Duplicate action.

Test checks the saved key, Replace opens the existing dialog, and Delete opens the panel's shared confirmation dialog. For Cloudflare use the exact secret name in the title. One muted warning explains that AI requests using the key will fail and deletion cannot be undone. Offer only Cancel and the danger Delete action, without a text field. Cancel makes no changes. Confirmed deletion leaves the provider and its preferences in place. Provider sections keep their model choices, switch and separate Remove provider action. When a provider has no usable key, show only a small Add key button beneath the provider heading and skip the missing-key status and hint. When no keys are saved, omit the table. Preserve the last known layout during refresh and use the panel's existing disabled-action feedback, not loading placeholders.

Add key and Replace share the same dialog. Add key requires a name; Replace keeps the existing name. Use a short description with an unbolded provider link, a masked field, an adjacent eye icon with Show key and Hide key tooltips, and Cancel and Save. Save still tests the key before storing it.

### Tidy Key storage without hiding sign-in

Under Key storage, show a normal-size Select storage provider dropdown without helper text. Keep the chosen store in the list with a checkmark. Before a store is selected, show Not signed in and the disabled generic Sign in button on the right. Choosing a store adds a row below the dropdown, like adding a provider. The row shows the store name on the left and, for an account-based store, a status pill and a small Sign in or Sign out button on the right. Do not show the account name. Keep the existing sign-in cancellation, browser link and store-change confirmation; let controls wrap at narrow widths.

The Cloudflare callback tab uses a centered card styled like XR Build's loading card. Inline only the styles and icons the standalone response needs. Show the green checkmark and Signed in only after sign-in succeeds. Show an error mark for failure and cancellation without echoing OAuth details into the tab.

### Make relay state a header control and show devices in the same kind of table

In the Packaged apps header, put the relay status pill and a switch on the right, matching provider headers. The switch reflects whether the relay exists, even if it is not answering. On offers authorization when needed; once authorized, switching on opens the existing price confirmation. It sends no setup request until the person confirms the price. Off asks for the existing removal confirmation before deleting the relay. Keep the last confirmed state while an action is pending and on cancellation or failure. Keep New devices and retain an error when the relay is unreachable. Omit the visible relay address and the relay-off setup hint; keep permission and price information in the setup flow. With no relay and a missing prerequisite, keep the switch drawn and disabled. Sign-in guidance belongs in Key storage; do not repeat it below Packaged apps.

Keep the Devices heading, count and the existing identifying and usage details. Use the same table pattern as Saved keys, with one row per device, a separate Type column, monthly Tokens, a plain text state and a right-aligned three-dot menu. Waiting devices offer Allow and Deny, allowed devices offer Revoke, and denied or revoked devices offer Allow. Keep any waiting code visible. Draw neither the heading nor the table when there are no devices.

### Show the app's current key without adding routing

Order the app AI controls Provider, Provider key, Model and token limits. The key field identifies the chosen provider's only key. Show Not configured when no offered provider is selected, with unavailable fields left unselected. Several named keys per provider and per-app routing remain separate work.

When no provider is ready, keep the existing Not configured row and Configure link above the disabled fields. Retain the last known provider offer through plugin reloads; an intermediate answer does not imply a deleted cloud key.

## Verification

Use disposable account responses, the local relay fixture and the existing Chrome launcher. Record a focused red run with the new regression and unchanged product code. Verify external secret and config removal, the gateway failure path, accepted replacement and deletion back to the cloud. Exercise the key and device menus, storage sign-in/out layout, relay setup price, cancellation and confirmed removal. Keep whole-page before and after pictures at matching viewport, theme and data, plus captures of the open menus, missing-key and relay consent states. Use hosted CI first, then the focused repeat lane, and retain the results and reviewed artifacts.
