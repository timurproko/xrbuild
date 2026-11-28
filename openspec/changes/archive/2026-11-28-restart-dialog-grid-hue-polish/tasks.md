# Tasks

## 1. Restart dialog shows Restart and Close only

- [x] 1.1 Hide the copy action whenever the log box is hidden (finished Update summary); keep it for running and failed output.
- [x] 1.2 Remove View job from the maintenance progress dialog and reword the failed-Update hint that refers to it.
- [x] 1.3 When Restart is shown, render Close as secondary; otherwise Close stays primary.
- [x] 1.4 Update rebuild-dialog and view-job tests for the new action set.

## 2. Hands grid opacity defaults to 0.1

- [x] 2.1 Use 0.1 as the grid opacity when no stored value exists; keep stored values.
- [x] 2.2 Cover the default in the Hands page test.

## 3. Hue slider thumb is centred on its track

- [x] 3.1 Offset the WebKit hue thumb for the 8 px track so it centres like the normal slider; Firefox already centres.
- [x] 3.2 Check the colour popover in the browser against the normal slider.

## 4. Empty Analytics reads No data yet.

- [x] 4.1 Change both Analytics empty notes in app.js from "No data." to "No data yet.".
- [x] 4.2 Update any test that matches the old text.
