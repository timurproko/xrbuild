# Design

## When Update shows

Discovery stays a lightweight `ls-remote`. When it reaches origin and finds new commits, `RemoteUpdates` calls `prepare`, which the panel sets to the Update feature's `prepareOffer`, and publishes the offer only once that returns true. `prepareOffer` is true when a list read already covers the offer, and otherwise joins the shared list read (`readIncoming`, the read the dialog's check uses, which fetches origin's default branch into its remote-tracking ref and never moves a branch, index or working file).

A read covers an offer when, for each checkout the offer says is behind, it read that checkout successfully up to the commit the offer names or after the offer found it, and it was read after the last Update that moved a checkout ended. The feature keeps the newest covering read, so a later read that fails does not take away the list an offer opens.

## A read that fails

When the list read fails, the offer is not published and whatever was published stays, an earlier offer included. `RemoteUpdates` tries again by itself after `LIST_RETRY_MS` (30 seconds), doubling the wait after each failure up to the five-minute check interval; a publish resets it. A check that did not reach origin publishes what it last knew, as before, and reads no list.

## Jobs

A job's admission pauses discovery, which aborts the signal `prepareOffer` holds. The feature then leaves the shared read: a read no dialog waits for stops, and its Git processes end before admission goes on; a read a dialog waits for goes on. An Update job also stops a list read still running when its body starts (the quiet refresh of the dialog whose Update was pressed) and waits for its Git processes, because both fetch the same ref. An Update that moved a checkout clears the covering read when it ends, because the checkouts it compared against moved; one that moved nothing keeps it.

The conflict dialog's replan fetches the workspace's tracking ref as the list read does, and Git refuses a second fetch of one ref while the first runs. The replan therefore pauses discovery, so a list read no dialog waits for stops and its Git processes end, waits for a dialog's read to finish, and keeps discovery waiting until it is done; a check it held back runs after it. The conflict dialog's other reads, one of which every Update click makes, only read local refs and leave discovery alone.

## After an Update

An Update ends by recording the tips it proved local. When it moved a checkout, an offer for a checkout it did not prove is withheld rather than kept: the list it opened was read before the Update moved anything, and Update shows only with its list read. The check that runs once the Update ends reads the list again and offers it anew. An Update that moved nothing, such as one that could not fetch, leaves that list true, so its offers stay and still open it at once.

## The dialog

`GET /api/update/incoming` marks the read `ready` when Update is offered and a read covers the offer. The dialog then draws that list at once, with "Checked origin" and the read's age, and starts a quiet check: the list stays on screen while it reads, an answer that read a checkout replaces it, and an error or an answer with no checkout read changes nothing. Pressing Update stops the quiet check and pins the commits of the list on screen, which the update job applies after fetching again, so a list that went stale never applies a later commit. With no ready read the dialog checks first, as before. The dialog's Update button carries no tooltip: it is never disabled there, so nothing needs saying.

Closing the dialog during its read drops the `POST /api/update/incoming` request, which stops the read's Git processes. The route treats the cancellation that follows a dropped request as the end that request asked for and logs nothing; any other error, a cancellation the browser did not ask for included, still answers 500 and is logged.

## Development snapshots

An isolated development snapshot never offers Update, so it sets no `prepare` and never fetches for a list.
