## 1. Source export leaves out agent scratch

- [x] 1.1 Add `.artifacts` to the source payload's omitted names.
- [x] 1.2 Test that a write under the app's `.artifacts` during staging leaves the export finishing without that folder, and list `.artifacts` among the payload filter's exclusions.
- [x] 1.3 Describe the exclusion in `docs/source-export.md`.

## 2. Private ledger folder below a second drive's root

- [x] 2.1 Restrict a new private folder on Windows without rewriting an owner that is already the current user.
- [x] 2.2 Test that the ledger records an outcome below a folder with a second NTFS drive's root access list, and that its folder is owned by and open only to the current user.
- [x] 2.3 Describe the owner rule in `docs/development.md`.
