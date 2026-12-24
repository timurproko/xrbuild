## Context

`HandMeshClient` sends `POST /connect` from its constructor with a two-second abort. On failure it set its status to
skeleton fallback and stayed there; the Hands view and the runtime build one client per mesh descriptor, so nothing tried
again. A one-core run of the joint axes mesh Chrome test showed the cause: the gateway, which shares the panel's process,
answered the connect preflight 6.7 s after it was sent.

## Decisions

- **Retry only when no reply arrived.** A timeout or a transport failure can pass on a loaded machine. A reply that
  refuses the connection or fails negotiation would be the same on the next attempt, so it stays final, as before.
- **Same epoch.** The managed gateway keeps a consumer that connects again with its epoch, and the packaged loopback
  gateway does the same. A new epoch would retire the old one and count toward the managed gateway's limit of 64
  retired epochs.
- **First retry at once, then 1, 2, 4 and 5 s.** A gateway that handled the late request treats a consumer silent for
  two seconds as gone: the managed one marks the view disconnected until its next frame, the packaged one fails its
  mesh. Retrying at once keeps that window. The capped pauses keep a gateway that is gone for good to one small request
  every 7 s or less.
- **The diagnostic stays until a connect succeeds.** `connectError` keeps the latest failure while retrying, so the Hands
  page's Mesh line does not flicker, and clears once connected.

## Risks / Trade-offs

- A client whose gateway stopped keeps sending one failing connect at most every 5 s until it closes. In a browser each
  failure is a console network error.
- The native page bridge refuses any second connect from a document. When its reply was late but the request arrived,
  the retry is refused and the page stays skeleton-only, as before.

## Validation

`packages/control-panel/test/hand-mesh-late-connect.test.ts` runs the real managed gateway and holds the first connect's
reply past the client's limit after the gateway handled it. Recorded rig hand frames then reach the gateway, with
geometry when the mesh supervisor is available. With the previous client the same test sends no frame in 20 s.
