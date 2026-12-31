# Tasks

## 1. When Update shows

- [x] 1.1 Publish an offer only once the list it opens is read, and retry a failed read quietly with a growing wait.
- [x] 1.2 Serve the covering read as ready, and let a starting job stop a read no dialog waits for.
- [x] 1.3 After an Update that moved a checkout, withhold an offer for a checkout it did not prove until the following check reads its list again, and keep the list of an Update that moved nothing.
- [x] 1.4 Stop a background list read before the conflict dialog's replan, since both fetch the workspace's tracking ref.

## 2. The dialog

- [x] 2.1 Open on a ready list at once with the age of its read, and read origin again quietly behind it.
- [x] 2.2 Log nothing when a closed dialog drops its read, and still log a read that fails.
- [x] 2.3 Drop the tooltip from the dialog's Update button.

## 3. Tests and docs

- [x] 3.1 Cover the slow origin, the newer offer, the failed early read and a workspace-only change after start and after a reload in Chrome tests, and update README.
