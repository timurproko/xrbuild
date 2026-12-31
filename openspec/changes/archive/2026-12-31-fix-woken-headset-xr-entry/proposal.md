## Why

On a real Quest, Play over Wi-Fi woke a sleeping headset that nobody wore and opened XR Build Dev. Its page loaded and asked for XR, the panel handed the proximity sensor back at that same moment, and the request was never answered: XR Build Dev made no progress for 10 s and gave way to Meta Browser, which drew only once the person put the headset on and pressed Enter. The two runs with the headset worn entered XR in about half a second.

## What changes

- On the XR Build Dev lane, a woken headset keeps Meta's simulated put-on after the page loads, until the first immersive frame or until XR Build Dev gives way to Meta Browser; the sensor is handed back then.
- The Meta Browser lane still hands the sensor back once its page loads, because that page waits for the wearer's Enter.
- Stop, a failed start, the 60 s no-page deadline and the later recovery of an unreachable hand-back are unchanged, as is the fallback to Meta Browser.

## Impact

`packages/control-panel` (headset Run), its headset Run tests, the wake check's evidence notes, `docs/development.md`, `docs/pc-checks.md` and the headset plugin README.
