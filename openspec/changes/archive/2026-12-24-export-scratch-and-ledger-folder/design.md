## Context

Source export inventories the app and its local packages through one filter, `sourcePayloadPath`, copies each listed file into a fresh stage, and fails when a copied file's hash differs from the inventory. `.artifacts` was not in that filter; the source-payload test even listed `.artifacts/index.js` as an example of an ordinary dot folder. The embedded build inputs and the managed Vite watcher already treat `.artifacts` as app scratch, and `docs/working-mode.md` tells agents to keep proofs there.

The cleanup ledger lives in `<home>/.xrb/maintenance`. A missing folder is created under a staging name, restricted by a PowerShell script that builds a new access list, sets the owner to the current user, protects the list and applies it, and is then renamed into place. Applying an owner needs the take-ownership right even when the owner does not change. Windows formats a second NTFS drive with a root that grants authenticated users Modify and has no CREATOR OWNER entry, so a standard user creating a folder there owns it but cannot rewrite its owner. The script failed, and every ledger write reported the folder as not private local state.

## Goals / Non-Goals

**Goals:** An export no longer fails because agent or tool scratch changed under the app while it copied; the ledger works for a home on a second drive.

**Non-goals:** Staging from a snapshot of the whole source (the hash check stays as the guard against real source edits during an export); deleting unmarked legacy staging folders, which stay kept and reported.

## Decisions

- **Exclude `.artifacts` by name, at any depth.** It matches the other scratch and cache names in the same filter and the watcher's rule. Ignored-by-Git is not used as the rule, because selected dependencies deliver their ignored `dist/` and `build/` outputs.
- **Write the owner only when it differs.** The script reads the folder's owner and calls `SetOwner` only when it is not the current user. .NET then applies only the access list, which the owner may always change. An elevated process whose new folders belong to Administrators still sets the owner, as before. The verification after it is unchanged: the owner is the current user and no account but SYSTEM and Administrators has other access.

## Risks / Trade-offs

- An app keeping real source under a folder named `.artifacts` loses it from exports. Its entries fail export with the package, field and target, so the loss is named rather than silent.
- The regression test for the owner rule can fail only for a standard user. Hosted Windows runners run elevated, where Administrators may take ownership, so there it proves the folder is created and restricted, not the missing right.
