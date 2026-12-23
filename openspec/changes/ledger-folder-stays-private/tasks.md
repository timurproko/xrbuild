## 1. The wipe keeps its receipt out of the ledger folder

- [x] 1.1 Write the test-temp migration receipt to `.xrb/state/` and still honour a receipt at the old `.xrb/maintenance/` place.
- [x] 1.2 Test that the migration and `pnpm panel:dev:clean` leave no `.xrb/maintenance` folder, and that an old receipt still counts as complete.
- [x] 1.3 Name the new receipt location in `docs/development.md`.

## 2. An open ledger folder is replaced without reading it

- [x] 2.1 Tell a check that found the storage open apart from a check that could not run.
- [x] 2.2 Set an open ledger folder aside unread, only the folder that failed, and create a new private one; refuse a new folder that holds entries once restricted.
- [x] 2.3 Check the ledger folder before a pending-cleanup retry reads the ledger.
- [x] 2.4 Test the recovery with a real open access list, an unverifiable check and a link, writers racing one recovery, and entries added to a stage before restriction.
- [x] 2.5 Describe the recovery in `docs/development.md`.
