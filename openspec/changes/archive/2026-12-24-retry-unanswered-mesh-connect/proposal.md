## Why

The SDK mesh client sent `/connect` once with a two-second limit and never tried again. On a loaded machine the reply
can come later than that: in a control-panel Chrome test pinned to one CPU core, the connect preflight was answered after
6.7 s, the client gave up at its limit and sent no frame for the next 30 s. The Hands view, and a desktop app, then
draws the skeleton only for the rest of the session, until the app or panel restarts.

## What Changes

- A connect attempt that gets no reply within two seconds, or fails before any reply, is sent again with the same consumer
  epoch: at once, then after pauses of 1, 2, 4 and then 5 seconds, until one connects or the client closes.
- A reply ends the attempts, including a refusal or a negotiation the client cannot use, as before.
- Each attempt keeps the two-second limit and its `no reply within 2 s` diagnostic; it clears once an attempt connects.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-postprocessing`: the standard SDK mesh consumer tries an unanswered connection again.

## Impact

People notice it only when the first connect reply is late: the mesh appears a moment later instead of never. The managed
panel gateway and the packaged loopback gateway accept the same consumer's repeated connect. The native page bridge
refuses a second connect by design, so there a retry helps only when the first request never arrived. Gateways,
processors and the protocol do not change.
