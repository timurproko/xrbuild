## 1. Keep Agents keys in sync with their cloud resources

- [x] 1.1 Add focused, stateful regression coverage and record the failing state before changing the store.
- [x] 1.2 Reconcile tracked resource metadata on refresh and after eligible call failures without clearing records on inconclusive errors.
- [x] 1.3 Repair stale references when saving a valid key and preserve the existing cloud delete and partial-failure behavior.

## 2. Show saved keys with a status and row actions

- [x] 2.1 Render Name, Provider, Date, Tokens and Status under Providers, with the exact Cloudflare name and the panel's shared row and menu patterns.
- [x] 2.2 Route Test, Replace and confirmed Delete through the existing key operations; keep provider settings and the small Add key button.
- [x] 2.3 Exercise the table, key actions, and simple Cancel or Delete confirmation in the existing browser fixture.
- [x] 2.4 Simplify Add key and Replace, and verify visibility toggling and validation before save.

## 3. Give Packaged apps the same header and table patterns

- [x] 3.1 Render a status pill and a relay switch in the Packaged apps header with existing permissions, price consent and removal confirmation.
- [x] 3.2 Render a device table with existing device details, plain-text statuses and state-specific menus.
- [x] 3.3 Exercise setup, cancellation, removal and device operations through the panel fixture.

## 4. Compact Key storage without changing account operations

- [x] 4.1 Add a row for the chosen store below the standard selector. Show its sign-in status and a small Sign in or Sign out button on the right, with no account name.
- [x] 4.2 Render the proposed states from shared components for design approval before editing product UI.
- [x] 4.3 Cover signed-in and signed-out states in the panel browser fixture.
- [x] 4.4 Style the standalone Cloudflare callback and verify success, failure and cancellation.

## 5. Show the current provider key in the app AI tab

- [x] 5.1 Put Provider, Provider key, Model and token limits in order and show the unconfigured state without adding multi-key routing.
