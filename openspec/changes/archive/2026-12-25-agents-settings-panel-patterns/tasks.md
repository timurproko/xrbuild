## 1. Store keys in

- [x] 1.1 Make Store keys in a one-column `SelectField` in `.settings-card-fields` with store names as labels and the selected store's note as its hint.

## 2. Account and API key status

- [x] 2.1 Show the account and each API key as a field with a `Badge` pill and normal buttons, a hint for detail and an error line for a failed sign-in or key test.

## 3. Add provider and loading

- [x] 3.1 Put Add provider in its own `.settings-card-fields` row, drop the empty-list line, and draw the section before its first answer with Refreshing in the dropdowns.

## 4. Built-in Cloudflare OAuth client

- [x] 4.1 Read the Cloudflare client id from `CLOUDFLARE_DEFAULTS`, remove the OAuth client id field, and accept in `storage/update` only fields the selected store declares.
- [x] 4.2 Cover the layout in the Agents browser test and the built-in client in the plugin tests.

## 5. Sections, relay and key dialog

- [x] 5.1 Draw Key storage, Providers, each provider and Packaged apps as `settings-destination` sections with dividers; show a provider's fields while its switch is on.
- [x] 5.2 Draw the relay as a status field leading its settings, keep its button drawn and off before setup is possible, and list devices as `Item` rows only once one registered.
- [x] 5.3 Draw the key dialog as an `ask` dialog and remove the page's own layout rules from `style.css`.
- [x] 5.4 Cover the provider section, the relay field, the loading state and the model placeholder in the Agents browser tests.
