## Decisions

- **Slow means GPU-bound.** A step down needs tracking under 55 Hz for 1 s, at least 2 results in that second (a stalled tracker is not a slow one, a live 8 Hz tracker is) and inference filling at least half of each second. Each input has its own window, so a healthy tracker never hides another's slowdown. A 30 fps camera at 8 ms inference is never throttled.
- **Headroom is short inference.** A step up needs 3 s of mean inference at or under 10 ms (an idle GPU gives 6-8 ms). Tracking rate cannot be the test: a camera-limited tracker never reaches 55 Hz.
- **No cascade.** After every change the rate is ignored for 1.5 s, while the one-second window still holds the old rate.
- **No flapping.** A step down within 15 s of a step up doubles the next hold (up to 48 s); 60 s without a change forgets it.
- **A gone tracker releases the page.** With no inference results for 3 s the rate returns to 60.
- **Scope.** Every app whose input provider reports inference timing; with the switch off the host asks for no timing for the governor. The opt-in hand timeline keeps requesting its own. The switch is the desktop Run setting **Frame-rate governor**, saved as `plugins.desktop.frameGovernor`.
- **The cap is what CEF received.** The rate is applied to the page first and logged and shown afterwards, and again when the browser is replaced.
