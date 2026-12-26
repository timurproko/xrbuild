## 1. Save several named keys for one provider

- [ ] 1.1 Keep `providers[].keys` with stable ids, unique names and the first key as default, and read the single-key settings as the `default` key with no cloud request.
- [ ] 1.2 Give each key its own secret and gateway provider configuration in the cloud key store, and its own credential on This PC, with reconcile, repair, delete, move and leave working per key.
- [ ] 1.3 Count tokens per key each month and report them with each key in the plugin state.

## 2. Send each call with its chosen key

- [ ] 2.1 Accept an optional key on chat and image calls, send its alias, use the default key when none is named, and refuse a key that is not saved before any provider request.
- [ ] 2.2 Save the app's key choice in its AI settings, pass it on calls from panel runs, and refuse a missing choice in the app route and at Build or Publish.

## 3. Route the app's key through the relay

- [ ] 3.1 Sync the app's key choice and the saved key ids to the relay, and send the alias or refuse a deleted key there.
- [ ] 3.2 Report the relay's code version and update an older relay in place, keeping its secret bindings and devices.

## 4. Show every key in Settings > Agents

- [ ] 4.1 Show one Saved keys row per key with its own tokens, status and Test, Replace and Delete, mark the provider default, and keep Add key on providers with keys.
- [ ] 4.2 Cover adding a second key, the duplicate name refusal and deleting one of two keys in the panel's browser fixture.
- [ ] 4.3 Keep a popover menu open on the click that opens it: the page-wide menu close skips the design system's popover menus, which close themselves.

## 5. Choose the key in the app AI tab

- [ ] 5.1 Make Provider key a choice of Provider default and the provider's keys, with Deleted key (not available) and its error for a missing choice.
- [ ] 5.2 Update the Design section's key dialog sample to the new key shape and the runtime readme's AI settings list.
