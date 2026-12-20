# Design

## Evidence and scope

An unchanged Windows checkout fails both Calibration cases, the Launcher component case and the 60-second workspace-onboarding case with browser execution enabled. The Design Gallery Theme case passed in isolation, so that single run does not explain the earlier Settings navigation timeout. A workflow-only comparison exposed additional browser failures; it is a case inventory, not evidence that every case still fails on the latest default branch.

Track each failing case as fixed, already passing, or separately owned. Match failure names, stack locations and failure conditions rather than grouping all browser failures as flakes. Do not edit the separately owned Hands presets, shared tooltips, remote Update status, Settings save conflict, tab geometry, sidebar rename, source export or embedded calibration marker journeys. The separate silent onboarding stall is excluded.

## Fixture boundaries

- Calibration: observe completion of the mounted page and the current document after a Rebuild, not a placeholder element before page startup. Keep passive navigation, warning and recovery actions, result controls, a failed build without a reload, a successful Retry with a reload, and the absence of real compiler or device work.
- Publication and console: identify the specific state or action whose readiness was assumed. Assert the visible state, status, typography, scrollport or stored value after the corresponding operation settles. Do not replace product behavior with a simulated answer merely to satisfy the assertion.
- Shared navigation: diagnose timeouts against the affected callers, including the Settings route in Design Gallery. Change the shared helper only when the failure comes from the helper. Preserve the difference between shell readiness and behavior-specific readiness; do not make a navigation failure pass by swallowing errors or extending the deadline.
- Workspace onboarding: perform each existing no-write check against its disposable root, keep all route and catalog assertions, and avoid redundant copies or reloads. Close test-owned panels before their roots are removed. Preserve the 60-second deadline for browser coverage and leave the separate runner stall to its owner.
- Launcher: use the embedded workspace's declared dependencies and the existing public browser test helper. Keep the actual Launcher card, first-mount geometry, rendered draw, and the no-destination-navigation behavior. Move the case to the Launcher owner suite only if the existing required embedded job demonstrably executes it; retain an explicit before/after case mapping.
- Remaining Windows failures: reproduce any still failing test with only its documented prerequisites. Separate native process or cleanup failures from failed assertions; change the owning fixture rather than weakening verification or treating an exit as a skip. Report a product-level defect separately if the diagnosis would require a change outside test repair.

## Verification

Use hosted jobs for the suites and local Windows browser runs only for failures and repeat rounds. Keep independent heavy runs serial. Check that the changed tests reject the guarded failure, keep the full assertion coverage, and pass their required clean repeat rounds. Record the exact exercised cases, jobs and outcomes; skipped cases do not count as passing browser coverage.
