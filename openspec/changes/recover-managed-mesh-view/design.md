## Design

A frame gap marks a ready managed view failed without closing the owner-bound gateway or stopping its processor. A valid frame for the admitted epoch and generation restores the view. Retry also clears this specific stale-view failure without replacing its endpoint or changing the saved configuration. Other failures retain their existing handling.

Owner Stop and session heartbeat retirement remain responsible for closing the gateway and draining the owned processor. Retry rejects an already closed gateway, including if closure occurs while the route discovers plugins. A stale view is not proof that its owner has ended.

## Verification

Exercise the SDK Pause helper with a recorded hand frame through the real gateway, and exercise the panel Retry route against a stale view and an explicitly retired run.
