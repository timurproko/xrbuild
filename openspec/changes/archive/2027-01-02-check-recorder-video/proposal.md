## Why

Recorder can save app video, but Debug Tests cannot compare the files it makes. This change carries the deferred comparison forward within the existing five-minute limit. The request approves the separate check and the shared deadline across admission and Results.

## What Changes

- Add a separate Recorder video comparison using the ready test copy and host.
- Use the Play deadline for execution, owned cleanup and saved Results; distinguish missing readings from broken files.

## Capabilities

### Modified Capabilities

- `pc-checks`: adds the video comparison and specifies the Play-to-Results boundary.

## Impact

Debug Tests and its result archive only; capture, the native host and the viewer are unchanged.
