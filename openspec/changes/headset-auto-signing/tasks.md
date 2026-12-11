# Tasks

## 1. Atomic per-app local identity creation

- [ ] 1.1 Add absent/usable/blocked/interrupted classification and cryptographic pair verification without mutation; synthetic cases cover both missing files, malformed secrets, wrong password/alias, empty directories, unsafe ownership, links and shared files.
- [ ] 1.2 Implement configured-tool generation with a random password of at least 256 bits, private stdin and restricted current-user permissions before secret writes; fixture probes assert arguments, ACL/mode refusal, redaction and no tool discovery/download.
- [ ] 1.3 Add an external per-app lifecycle lock, exclusive temporary pair writes, validation and atomic no-overwrite publication; fault-injection/concurrency tests cover cancellation, crashes, destination collisions, stale/foreign state and retry after publication.
- [ ] 1.4 Document the helper lifecycle and compatibility invariants next to the signing module; focused tests show complete legacy pairs remain byte-identical and no partial identity is repaired.

## 2. Automatic Build admission and honest Setup status

- [ ] 2.1 Add the optional generic pre-build preparation hook with frozen identity, log and cancellation input, called in the admitted job before resolve/stage; panel fixtures cover ordering, cancellation and packagers without the hook.
- [ ] 2.2 Wire the headset hook to create only absent identities and reuse complete pairs; focused pipeline fixtures prove partial/invalid identities stop before staging and failures after creation retain the same key.
- [ ] 2.3 Keep status and tool Setup read-only for signing, allow automatic-create eligibility without a provisioning action, and show one creation log line plus matching ready-checklist note; adjust the existing renderer's hidden ready-detail behavior and cover ready/blocked cards, app switching and missing tools in focused UI/status fixtures.
- [ ] 2.4 Update the generic setup/target contract documentation and headset Build guidance; selected-identity tests show no passwords or private configuration are exposed in browser responses.

## 3. Password-safe actual package signing

- [ ] 3.1 Audit and replace any opaque password-bearing signer transport with a fixed configured-tool invocation using private stdin; spawn-level fixtures assert no password in arguments, environment, commands or temporary password files.
- [ ] 3.2 Bound and redact child output/errors, enforce cancellation and drain child processes, and retain immutable identity checks; synthetic echoed-secret failures and repeated-signing tests prove redaction and unchanged key bytes.
- [ ] 3.3 Update signing-operation guidance for secret transport; focused pipeline/embed-mode fixtures show the verified inventory path and zero-argument target capability remain unchanged.

## 4. Private storage boundaries and local-development guidance

- [ ] 4.1 Exclude the entire signing/control/generation subtree before snapshot reads, copies, refresh backups and JSON rebasing, including internal aliases; dev-workspace fixtures instrument secret reads and cover reused snapshots without deleting existing identities.
- [ ] 4.2 Establish ignored signing storage before creating files and refuse already tracked signing paths; disposable repository fixtures prove ordinary staging cannot include new credentials and no real repository secret is inspected.
- [ ] 4.3 Extend source-export and selected public-build leak fixtures with synthetic permanent/temporary signing sentinels; explicit sensitive inputs refuse while private non-input storage is absent from trees, artifacts and portable reports.
- [ ] 4.4 Update root/headset READMEs and development/privacy guidance with automatic signing, both-file encrypted backup, uninstall/data-loss consequences, local-development-only scope and deferred secure import; compare every documented status/message against the focused fixtures.
- [ ] 4.5 Only after UX approval and working automatic signing, launch this worktree's dev panel on port 5194 with its own outside-checkout isolated snapshot and no source signing material copied; report the reachable URL and dev-snapshot-only identities, leaving only this requested preview running for the person.
