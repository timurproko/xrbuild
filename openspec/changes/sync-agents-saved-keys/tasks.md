## 1. Keep Agents keys in sync with their cloud resources

- [x] 1.1 Add focused, stateful regression coverage and record the failing state before changing the store.
- [x] 1.2 Reconcile tracked resource metadata on refresh and after eligible call failures without clearing records on inconclusive errors.
- [x] 1.3 Repair stale references when saving a valid key and preserve the existing cloud delete and partial-failure behavior.

## 2. Show saved keys with a status and row actions

- [ ] 2.1 Render Name, Provider, Date, Tokens and Status under Providers, with the exact Cloudflare name and the panel's shared row and menu patterns.
- [ ] 2.2 Route Test, Replace and confirmed Delete through the existing key operations; keep provider settings and the small Add key button.
- [ ] 2.3 Exercise the table, key actions and exact-name Cloudflare delete confirmation in the existing browser fixture.
- [ ] 2.4 Simplify Add key and Replace, and verify visibility toggling and validation before save.

## 3. Give Packaged apps the same header and table patterns

- [ ] 3.1 Render a status pill and a relay switch in the Packaged apps header with existing permissions, price consent and removal confirmation.
- [ ] 3.2 Render a device table with existing device details, plain-text statuses and state-specific menus.
- [ ] 3.3 Exercise setup, cancellation, removal and device operations through the panel fixture.

## 4. Compact Key storage without changing account operations

- [ ] 4.1 Keep the store selector, account status and account controls on one responsive row, with Sign out in a menu and Sign in visible when needed.
- [ ] 4.2 Render the proposed states from shared components for design approval before editing product UI.
- [ ] 4.3 Exercise signed-in and signed-out states and capture the whole Agents page before and after, plus the key and device menu states.
- [ ] 4.4 Style the standalone Cloudflare callback and verify success, failure and cancellation.
