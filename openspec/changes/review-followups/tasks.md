# Tasks

## 1. Jobs Clear preserves the Update recovery chip

- [x] 1.1 Separate the latest maintenance attempt from job history and verify with job/status tests that Clear drops terminal jobs without changing the recovery decision or active blockers.
- [x] 1.2 In `status-bar-rebuild-browser.test.ts`, cover a failed Rebuild with Update available, a delayed running snapshot for that same job after its terminal event, clearing Jobs, refreshing the page, and a newer maintenance outcome that supersedes the failure.

## 2. Queued errors surface after Retry progress closes

- [x] 2.1 Hand off queue ownership during Retry and release it on progress dismissal; in `update-error-browser.test.ts`, hold the job-status read, dismiss progress, and verify the queued Apps notice appears intact before release of the read, without cancelling or starting another Update.

## 3. A receipt refresh survives a failed passive read

- [x] 3.1 Preserve newer receipt refresh demand across an older failed read; in `run-settings-state.test.ts`, cover the replacement GET, another failure without a retry loop, and the unchanged bounded action wait.
- [x] 3.2 Add a focused Apps browser regression that signals a receipt change during a passive GET, rejects that GET, and verifies the next workflow action submits the new receipt without a second press.

## 4. Fullscreen close cancels app-owned input

- [ ] 4.1 Export the registration and unregistration hook, document it in the runtime README, and exercise a trusted held key on a focused closed-shadow canvas in `webgl-rendering-browser.test.ts`. Cover callback cleanup, exception isolation, blocked repeats and release, and retain the visible-target regression.

## 5. Settings displays every kept path and reason from Reset

- [ ] 5.1 Verify the upstream Reset-report PR is merged into `main` and merge `origin/main` into this branch without rebasing or force-pushing before touching this item; if it is not merged, stop and report the dependency.
- [ ] 5.2 Preserve and render the Reset POST report, with an Apps browser test where a foreign active slot is removed and two unreadable documents remain visible with their reasons despite a failed follow-up read.

## Workflow follow-up

- Keep browser/test scratch in the ignored `.artifacts/` directory, stop disposable instances, and compare the five audited prerequisite resources against their baseline before handoff. Do not run the full suite.
