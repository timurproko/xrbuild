# Proposal

## Why

Update applies whatever origin holds at the moment it fetches, so a person cannot see what is about to land before it does. They should be able to review the incoming pull requests first and then update to exactly those commits.

## What Changes

- Choosing Update opens the dialog on a plain list of what will come: per checkout, Core then Workspace, each pull request's number, name and folded details. One primary Update starts the update.
- Update lands exactly the commits that were listed in each checkout. A change merged after the review waits for the next Update, and the log names it.
- Before the update starts the dialog has no Cancel; the corner close and Escape close it, stop the read and change nothing. Cancel appears only while the update runs.
- The list is read with Git alone and needs no GitHub sign-in. It writes only origin's remote-tracking branch and fetched objects.

## Capabilities

### Modified Capabilities

- `control-panel`: A review of incoming pull requests before Update, and an Update pinned to the reviewed commits.

## Impact

The Update dialog (`rebuild-dialog.js`, the progress dialog composite), the Update routes (`GET` and `POST /api/update/incoming`, `POST /api/update` taking the reviewed commits), `fastForward`, the Design Job progress page and the Update browser tests.
