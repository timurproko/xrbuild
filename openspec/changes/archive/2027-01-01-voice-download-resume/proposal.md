## Why

A voice model download that lost its connection failed at once, deleted the partial file and left the Models row without a reason, so a person had to guess and download the file again from the start.

## What changes

- Retry a dropped download a bounded number of times, each retry continuing from the bytes already received after checking the host's range answer.
- Keep the partial bytes when the retries end, so the next Download continues from them; a damaged or outdated partial file starts again.
- Keep one short reason beside Download in the Models row until the next press, also after a page reload.

## Capabilities

### Modified capabilities
- `voice-assistant`: Resumable voice model downloads and their failure reason in the Models row.

## Impact

The control panel's voice model store, its download route and the Models row change. Cancel, the final size and SHA-256 check and the Gemma Terms acceptance keep their behavior.
