## 1. Publisher account contract

- [ ] 1.1 Add the optional `account` capability to the `Publisher` types and reject an incomplete one at discovery, with tests.
- [ ] 1.2 Add panel routes and jobs for account status, sign in and sign out, and re-discover publishers after an account job or a config save, with tests.

## 2. Signed-out publisher on the Publish tab and in Settings

- [ ] 2.1 Show the account row with Sign in or Sign out on the Settings page of a plugin whose publisher declares an account.
- [ ] 2.2 Add the warning variant of the publication result block, use it for the not-configured case and keep normal text in both variants.
- [ ] 2.3 Mark an unconfigured or unreachable destination with the warning mark in the Publisher dropdown, with tests.
- [ ] 2.4 Add a Design gallery case for the account row and both result block variants.

## 3. Plugin-supplied choice fields

- [ ] 3.1 Accept `choice` config fields with `dependsOn` in plugin metadata and validate saved values, with tests.
- [ ] 3.2 Serve validated, capped options from the plugin's `configChoices` and render them with the shared dropdown, reloading when a dependency changes, with tests.

## 4. Azure plugin: sign-in and destination

- [ ] 4.1 Scaffold `embedded/plugins/publisher-azure` with its manifest, settings, config and embedded test lane entry.
- [ ] 4.2 Implement the token provider and account status, sign in and sign out over the command-line tool, with tests on recorded output.
- [ ] 4.3 List subscriptions and storage accounts as choices, check website hosting and write access, and offer the explicit enable-hosting action, with tests against a fake API.

## 5. Azure plugin: publish, verify and unpublish

- [ ] 5.1 Implement the storage client (list, upload, copy, delete, lease, conditional write) and the in-memory fake used by tests.
- [ ] 5.2 Implement inventory ownership, `validate`, `status`, legacy `publish` and `unpublish` with public verification and restore on failure, with tests.

## 6. Azure plugin: versioned releases

- [ ] 6.1 Implement `releases.catalog` and `releases.publish` with retained immutable output, version rules and revision preconditions, with tests.
- [ ] 6.2 Implement `releases.activate` and `releases.delete` with ownership, integrity and conflict checks, with tests.
- [ ] 6.3 Store and serve the launcher card with the active deployment record, with tests.

## 7. Documentation

- [ ] 7.1 Document the account capability and choice fields in `docs/publisher-plugins.md` and `docs/embedded-extensions.md`.
- [ ] 7.2 Write the plugin README (setup, required role, layout, limits) and mention the plugin in `README.md`.
