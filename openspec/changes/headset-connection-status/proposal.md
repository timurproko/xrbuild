## Why

The Headset Run row can treat a single incomplete device check as a cable disconnect and disable Play. It also cannot distinguish an attached, sleeping Quest from an awake Quest. The reported screenshots show the change in status, but not which device or panel check failed on that PC.

## What changes

- Confirm a brief loss of the selected cable transport before publishing Disconnected, and recheck a transient cable inventory failure when Play starts.
- Read cable presence and headset power separately. Use the existing yellow Asleep badge when the attached Quest reports sleep and keep the existing Play behavior.
- Keep confirmed absence, authorization failures and ambiguous device selection visible. Leave Wi-Fi reconnect and the wake procedure unchanged.

## Capabilities

### Modified Capabilities

- `platform-targets`: Clarify Headset Run status and cable admission during an incomplete reading, when the device sleeps and when it is unplugged.

## Impact

Headset Run status, cable admission, Run documentation and targeted ADB, panel and browser tests. No new dependencies, settings or device setup.
