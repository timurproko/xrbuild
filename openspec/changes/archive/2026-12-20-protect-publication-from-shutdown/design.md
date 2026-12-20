# Design

## Context

The panel treats a running publication as non-cancellable. Its shutdown handlers check for active maintenance, but otherwise allow confirmation to stop busy work. A publication job can cover preparing, publishing, updating, activating, deleting a retained release or unpublishing. Its lifetime can include plugin work, child processes and cleanup after the publisher returns.

## Goals / Non-Goals

Keep active publication work intact when people request Restart or Quit. Preserve the existing treatment of other confirmed work, automatic restart behavior and how the panel relaunches. This does not change forced process termination or publisher recovery.

## Decisions

- Use the existing shared shutdown blocker rather than queueing a confirmed shutdown. This makes the refusal immediate and follows the pattern for Update and Rebuild. Once the job reaches a terminal state, a new request can proceed normally.
- Use the active `publication` job kind, including queued jobs; a queued publication can begin as other work ends. The usual cancellation policy for queued jobs is unchanged. Check after reading the request body so a job admitted during the read counts too.
- Close publication admission synchronously when the panel accepts shutdown. Restart already closes admission at its job gate; Quit must do so before its delayed shutdown callback. A concurrent request either reserves the publication first and blocks shutdown, or loses to the accepted shutdown and does not start a job.
- Show a publication-specific reason on the existing status-bar Restart control. The server remains authoritative if another tab or an older view requests shutdown.

## Risks / Trade-offs

- A person must try Restart or Quit again after the publication ends. The panel does not keep a confirmed shutdown pending behind publisher or network work.
- Exercise the real HTTP routes with a disposable publication on loopback. Use a controlled boundary to keep the job active without depending on upload speed or a live destination.
