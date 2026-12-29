## 1. Shared CI retry adoption

- [ ] Wire the optional dispatch input, eligible matrix step, pinned checkout, and isolated aggregate to the shared CI actions.
- [ ] Preserve normal CI behavior and prevent retry dispatches from cancelling normal CI, writing default-branch caches, or publishing footprints.
- [ ] Update the CI policy coverage and contributor guidance, and validate the adoption on hosted CI.
- [ ] Record the disposable protected-check validation as post-merge work because the shared retry requires the adopted caller on the default branch.
