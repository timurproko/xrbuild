## Context

The Quest connection check's Wi-Fi step woke a Quest lying on a desk. Its log shows the put-on, the awake reading, the XR Build Dev launch, the page loading and asking for XR 31 ms later, and the proximity sensor handed back 35 ms after that request. No further startup report came; after 10 s without progress XR Build Dev gave way to Meta Browser. In the same run, Play over the cable and Play over Wi-Fi in the recovery step found the headset awake and worn, took no sensor, and drew 0.3 to 0.5 s after the request.

## Decisions

- The XR Build Dev page enters XR without a person, so a headset nobody wears must still read as worn while that request is answered. The hold therefore ends at the first immersive frame on that lane, not when the page loads.
- When XR Build Dev gives way to Meta Browser after its page loaded, the sensor is handed back before Meta Browser opens: that page waits for the wearer, whose own sensor reading should govern. A fallback before any page loaded keeps the hold for Meta Browser's page, as before.
- The hold stays bounded: XR Build Dev's startup windows end in the fallback, and Stop or a lost connection hands the sensor back as before. No new timer is added.
- Whether an app keeps drawing once the sensor is back and the headset sleeps again remains a question for the `wake` check on a real Quest.
