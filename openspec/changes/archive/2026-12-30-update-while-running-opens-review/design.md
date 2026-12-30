## Context

`updateInPlace` (rebuild-dialog.js) always opens the Update review first, whether or not an app runs. Its Update
handler closes the review when the console reports a running app or a Debug test hold (`appRunning`), and
`startAndFollowJob` opens no progress dialog for a queued answer. The panel queues the update while an app or a
Debug test holds the host (`appHoldsHost`), fetches origin at once and starts it once the hold ends.
`update-queued-browser.test.ts` checks this: the review comes first and closes itself, and no other dialog or notice
opens.

## Goals / Non-Goals

- Make both older requirements say what the panel does today, consistent with Review what Update brings.
- Change no behavior and no other requirement.

## Decisions

1. Each requirement keeps its refusals and its queue; only the dialog sentence changes to name the review first and
   the closed review with no progress dialog after the press.
2. The Host running and Update during a test scenarios start from the press of Update in the review.

## Risks / Trade-offs

None: wording only.
