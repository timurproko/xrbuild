## Why

A managed app can pause its render callbacks while its owner remains active. Treating the resulting mesh frame gap as owner retirement closes the gateway and prevents both resumed frames and Retry from recovering.

## What changes

- Keep an active owner's gateway available when its mesh view becomes stale, and recover the view on valid frames or Retry.
- Continue retiring the gateway when its owner ends, and reject Retry for a retired run.

## Capabilities

### Modified capabilities
- `hand-postprocessing`: Managed mesh view liveness and recovery.

## Impact

The control panel's managed mesh gateway and Retry route change; processor selection and skeleton filtering do not.
