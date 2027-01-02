## Design

Choose handoff rerouting rather than serving cached host status: it avoids presenting an obsolete Rebuild notice as current after Update. When a warm transfer begins, the front cancels an unfinished, uncommitted `GET /api/host` upstream request and holds its original client request for the replacement, then reissues it once a worker is selected. This covers reads admitted before or after Update ends, including reads already in flight; it never replays requests with a response already committed. Preserve the request method, path, query and authorization headers, and respond at most once. If transfer is abandoned before ownership changes, reissue held reads to the old worker. Handle client disconnect, shutdown and worker failure without leaking requests. No mutation, other endpoint, upgrade or event stream receives this exception: their existing drain and ownership rules remain in force. A cold front restart follows the existing cold-restart behavior.

Revision reads and the check for pending workspace plugin continuation stay in activation. The six paired measurements recorded Update completion and replacement selection, but did not record old-worker exit, so they cannot establish whether the activation-only phase improved in at least five pairs. The earlier preparation ordering is removed rather than retained without that evidence.

Activation retains the complete application component readiness check for packager and publisher module resolution. A comparison in an isolated component build measured a content proof over source, installed output, receipt and lock at 4.8–6.2 seconds, versus 0.6–1.2 seconds for the full check. It was not clearly faster, so reuse is omitted. The previous quiet-computer hope of a 1.3-second saving and a 3.9-second total included reuse and is not a result of this change. The full check itself does not exclude an outside write between its last read and module selection; keeping it unchanged preserves that existing boundary.

Only after the old worker releases its services and exits may activation create packagers, publishers, panel extensions or panel tools, start pending workspace plugin work, or open the replacement listener. Failed preparation leaves the old worker serving under the existing warm-handoff rules.

## Validation

Cover host reads already in flight and newly admitted at the transfer boundary, abandoned transfer, client disconnect and normal draining of other requests. Preserve existing workspace-continuation and component checks. CI runs affected tests under the current local-test policy.
