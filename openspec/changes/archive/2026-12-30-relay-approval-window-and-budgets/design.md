# Design

The window is one relay-wide time, stored with the relay's settings. A build with AI on writes it as now plus 24 hours when the panel tells the relay about the app; Stop now and Accept for 24 h write zero and now plus 24 hours. The relay reports the time left, never the clock time, so the panel needs no shared clock.

A new installed app is approved only when the window is open and its app has fewer allowed devices than the cap; the cap is counted per app. Allow applies the same cap, so the cap holds however a device is approved. Published pages never use the window.

Token counts are kept per device and per app under the calendar month of the relay's clock, so a new month starts from zero without a reset. The budget is checked before a call is forwarded, so one call in flight can pass it by its own tokens. The relay version rises so a relay set up earlier is updated in place.
