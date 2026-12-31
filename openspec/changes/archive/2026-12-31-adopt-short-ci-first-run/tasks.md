## 1. Adopt the shared short plan and keep the repository guards blocking

- [x] 1.1 Configure the shared planner's always and covers lanes, remove the obsolete smoke list, and wire the quick checks into Name guard without changing pull request cancellation.
- [x] 1.2 Cover the adoption in CI policy tests and document the new selection and guard behavior.

Hosted pull request CI validates the changed policy tests and quick checks. It does not need a full manual dispatch.
