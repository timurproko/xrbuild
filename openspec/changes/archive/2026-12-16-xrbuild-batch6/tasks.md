## 1. Keep the existing New project action visible while the Active list scrolls

- [x] 1.1 Place the existing action below the list and preserve its styling, visibility rules, sticky headers and normal keyboard order.
- [x] 1.2 Add browser regression coverage for overflowing and compact sidebar states; capture before/after evidence from a disposable panel.

## 2. Keep restart progress visible and explain unexpected connection loss

- [x] 2.1 Trace interrupted Update requests, suppress expected transport errors during restart and show recoverable feedback on unexpected connection loss.
- [x] 2.2 Cover an in-flight Update request and unexpected disconnection in browser regressions using a disposable panel.

## 3. Open Browser Dev with accepted Unicode settings

- [x] 3.1 Move the nested dev target out of the wrapper request line without changing the app's settings or the wrapper's target and message checks.
- [x] 3.2 Cover a near-limit Unicode save and Browser Dev launch with a real panel, wrapper and separate-origin iframe.

## 4. Reflect live tracker activity in the Apps Hands preset chip

- [x] 4.1 Use the matching tracker state and frame rate, keeping existing preset or mesh diagnostics and resetting when the run stops.
- [x] 4.2 Cover status transitions in a disposable browser panel with injected tracker reports and no device.
