## 1. Managed agent instructions match the shared delivery templates

- [ ] 1.1 After plan approval, check that the default-branch delivery caller forwards both auto-merge events and that the maintainer has disabled repository auto-merge; stop if either prerequisite is unmet.
- [ ] 1.2 Run `delivery instructions --apply`, then inspect the diff and run `delivery instructions` to check the managed files.

## 2. Core delivery policy enables own-file live commits and small-change batching without app defaults

- [ ] 2.1 Add `.delivery/repo.json` byte for byte from the shared core repository fixture, with no app default folders or skill catalog.
- [ ] 2.2 Check fixture equality, candidate instructions and PR body with the delivery CLI; record the accepted policy snapshot and the expected default behavior until merge.
