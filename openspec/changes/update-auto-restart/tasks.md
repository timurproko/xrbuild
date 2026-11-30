# Tasks

## 1. A successful Update that needs a restart restarts the panel automatically when idle

- [ ] 1.1 Add a non-forcing in-place restart that reports a refusal instead of failing when the panel is busy.
- [ ] 1.2 After a successful Update with a restart requirement, close the result dialog and run that restart; on refusal, show the result with Restart and Close.
- [ ] 1.3 Cover success, busy refusal and failed-Update paths in the rebuild dialog tests.
