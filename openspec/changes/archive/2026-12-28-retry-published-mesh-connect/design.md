## Context

The page transport crosses the renderer, browser admission, and the packaged worker gateway. Renderer request sequences identify callbacks and fence late responses. Browser admission separately binds the top-frame context and its first mesh epoch. The worker currently starts its two-second active-consumer timer on the first connect, before the page knows whether it connected. The renderer can also report its own deadline as a 408 before the SDK's timeout handler runs.

## Goals / Non-Goals

- Recover the initial connection when its reply is lost or late, with the same document, epoch, and local worker.
- Keep the exact-route, document-generation and duplicate-sequence checks, bounded requests, navigation retirement, independent skeleton delivery, and final filtered mesh input.
- Do not change the managed or packaged loopback contract, allow a second consumer, reconnect an already streaming page, or change the page's rendering and input settings.

## Decisions

- A retry is a new request sequence for the already bound epoch, not a replay of a grant or an old request. Allow it only during negotiation, before frame traffic starts. Keep pending callbacks bounded and keyed by their attempt sequence, so a late reply cannot settle the retry. A still-busy first connect must not turn a valid same-epoch handshake retry into a final refusal or create parallel worker work.
- Use the existing initial-consumer deadline for a bridge negotiation without valid frames. A retry does not begin a new startup window or change verification and preparation deadlines. Start normal active-consumer timing with the first valid frame. Keep the loopback watchdog semantics intact.
- Treat a renderer-generated connect deadline as a retryable transport timeout. Keep the two-second per-attempt limit, existing SDK retry schedule, terminal gateway refusals and unusable negotiations, and unchanged frame timeout semantics.
- Use the isolated CEF fixture's real extracted online Desktop package, production bridge and SDK, prerecorded hand data and real fixture worker. Hold the first reply only after the gateway has handled it and record elapsed time, sequence advancement, epoch continuity, live skeleton input and first rendered geometry. Keep a negative case for a foreign epoch, a replayed sequence and document retirement; reuse the admission checks that already own those facts. Pin the changed host producer inputs under the existing reviewed-fingerprint guard without loosening it.

## Risks / Trade-offs

- The bridge retry exception could revive obsolete state if it is applied after frames or without exact document and epoch matching. Keep that exception local to unfinished negotiation and leave existing retirement checks in place.
- The current required PR jobs do not run the real CEF lane. Use the hosted Windows native lane after opening the PR, and record the targeted break check and consecutive runs. Use matching product captures if the native fixture can export them; prior managed-gateway screenshots are not packaged-app evidence.
