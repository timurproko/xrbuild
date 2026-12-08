## 1. Publisher account contract

- [x] 1.1 Add the optional `account` capability to the `Publisher` types and reject an incomplete one at discovery, with tests.
- [x] 1.2 Add panel routes and jobs for account status, sign in and sign out, and re-discover publishers after an account job or a config save, with tests.
- [x] 1.3 Add optional `setupStatus` and `setup` publisher hooks with a setup job that succeeds only after a ready re-check, with tests.

## 2. Signed-out publisher on the Publish tab and in Settings

- [x] 2.1 Show the account row with Sign in or Sign out on the Settings page of a plugin whose publisher declares an account.
- [x] 2.2 Show Install and the Prerequisite chip on the Settings page while a publisher's setup is required, and the blocked reason when it cannot be installed.
- [x] 2.3 Add the warning variant of the publication result block, use it for the not-configured case and keep normal text in both variants.
- [x] 2.4 Mark an unconfigured or unreachable destination with the warning mark in the Publisher dropdown, with tests.
- [x] 2.5 Add a Design gallery case for the account row, the prerequisite state and both result block variants.

## 3. Plugin-supplied choice fields

- [x] 3.1 Accept `choice` config fields with `dependsOn` in plugin metadata and validate saved values, with tests.
- [x] 3.2 Serve validated, capped options from the plugin's `configChoices` and render them with the shared dropdown, reloading when a dependency changes, with tests.

## 4. Azure plugin: sign-in and destination

- [x] 4.1 Scaffold `embedded/plugins/publisher-azure` with its manifest, settings, config and embedded test lane entry.
- [x] 4.2 Implement the token provider and account status, sign in and sign out over the command-line tool, with tests on recorded output.
- [x] 4.3 Report the missing command-line tool as a setup prerequisite and install it through the system package manager with fixed arguments, with tests using a fake installer.
- [x] 4.4 List subscriptions and storage accounts as choices, check website hosting and write access, and offer the explicit enable-hosting action, with tests against a fake API.

## 5. Azure plugin: publish, verify and unpublish

- [x] 5.1 Implement the storage client (list, upload, copy, delete, lease, conditional write) and the in-memory fake used by tests.
- [x] 5.2 Implement inventory ownership, `validate`, `status`, legacy `publish` and `unpublish` with public verification and restore on failure, with tests.

## 6. Azure plugin: versioned releases

- [x] 6.1 Implement `releases.catalog` and `releases.publish` with retained immutable output, version rules and revision preconditions, with tests.
- [x] 6.2 Implement `releases.activate` and `releases.delete` with ownership, integrity and conflict checks, with tests.
- [x] 6.3 Store and serve the launcher card with the active deployment record, with tests.

## 7. Documentation

- [ ] 7.1 Document the account capability and choice fields in `docs/publisher-plugins.md` and `docs/embedded-extensions.md`.
- [ ] 7.2 Write the plugin README (setup, required role, layout, limits) and mention the plugin in `README.md`.
