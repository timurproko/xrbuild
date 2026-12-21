## Why

Update refuses an off-default workspace even when its branch is clean and its commits are already on the remote default branch. Also, a successful Update can leave the previous remote-availability hint visible when an app starts, before another background check finishes.

## What changes

- Recover an eligible workspace onto the advertised default branch without rewriting the original branch or overwriting local work. Explain why recovery was refused when Git state is unsafe.
- Clear the consumed Update offer from the explicit job's result, without suppressing a later offer for genuinely new commits.

## Capabilities

### Modified Capabilities

- `control-panel`: Workspace branch recovery and maintenance status after Update.

## Impact

The Git mutation applies to an independent workspace during explicit Update, not to the running core or a background check. Update keeps its existing protected data, LFS, follow-up, and restart rules. The result dialog and shared status bar retain their existing layouts.
