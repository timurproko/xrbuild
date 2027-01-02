## Design

During replacement preparation, remember the loaded core and workspace Git revisions and read the Update receipt to identify a possible workspace plugin continuation, concurrently with service discovery where practical. Preparing the continuation is read-only: it neither claims the receipt nor starts a job. Preserve the continuation's existing receipt and revision checks at execution, so a change or competing claimant cannot run stale work. Preserve direct startup and startup-recovery behavior, including the existing error handling for a failed resume check.

Activation retains the existing complete application component readiness check for packager and publisher module resolution. A comparison in an isolated component build measured a content proof over source, installed output, receipt and lock at 4.8–6.2 seconds, versus 0.6–1.2 seconds for the full check. It was not clearly faster, so the approved fallback leaves reuse out. The original measurements hoped for 3.9 seconds from Update completion to the new panel answering with unchecked reuse; this change does not claim that result.

The current full check does not exclude an outside write between its last read and module selection. Keeping it unchanged preserves that existing boundary; no timestamp-only shortcut or weaker reuse is introduced.

Only after the old worker has released its services and exited may activation create packagers, publishers, panel extensions or panel tools, start the pending workspace plugin job, or open the replacement listener. Failed preparation leaves the old worker serving under the existing warm-handoff rules. The original measurements are lab medians, not a latency guarantee.

## Host status reads during handoff

Choose handoff rerouting rather than serving cached host status: it avoids presenting an obsolete Rebuild notice as current after Update. When a warm transfer begins, the front cancels an unfinished, uncommitted `GET /api/host` upstream request and holds its original client request for the replacement, then reissues it once a worker is selected. This covers reads admitted before or after Update ends, including reads already in flight; it never replays requests with a response already committed. Preserve the request method, path, query and authorization headers, and respond at most once. If transfer is abandoned before ownership changes, reissue held reads to the old worker. Handle client disconnect, shutdown and worker failure without leaking requests. No mutation, other endpoint, upgrade or event stream receives this exception: their existing drain and ownership rules remain in force. A cold front restart follows the existing cold-restart behavior.

## Validation

Cover ordering across prepare and activation, the unchanged full readiness check, recovery and direct startup. Verify a deferred workspace continuation is not claimed or started before activation and still rejects a changed receipt or revisions. Cover host reads already in flight and newly admitted at the transfer boundary, abandoned transfer, client disconnect and normal draining of other requests. CI runs affected tests; follow the current local-test policy.
