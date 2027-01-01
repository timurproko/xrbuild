## 1. Preparation under Prerequisites before Play

- [x] 1.1 Each test declares its preparation rows, and Prepare, Build, Install, Verify and Set up make them ready in order from one press, reusing a ready one
- [x] 1.2 Checks receive what was prepared and never copy, build, install or remove an app after Play; the window's first page is the test's first step
- [x] 1.3 A step over Wi-Fi gets the Wi-Fi row, and a step over Wi-Fi alone ends on the Quest connected over Wi-Fi
- [x] 1.4 Test: a check source other than preparation.mjs that asks for a copy, a package or an adb install fails the rule

## 2. Prerequisites rows and header

- [x] 2.1 Prerequisites lists only rows with a state, and the shared code refuses a row without one
- [x] 2.2 The folded header takes each badge from its row and counts only rows that read Ready
- [x] 2.3 The header shows the last known result or Refreshing until every row is read, Play waits for the new read, and the reads run at once
- [x] 2.4 Test: every state's folded badge matches its row, every test's rows have a state, and a delayed read shows no partial count

## 3. Embedded Headset package and the time limit

- [x] 3.1 The off-head wait is 3 minutes, read every 30 seconds, with the Wi-Fi state logged and restored and the evidence saved on a miss
- [x] 3.2 The embedded server logs who stopped it
- [x] 3.3 Each test's expected time and declared waits are listed, with the tests still over five minutes and their split
- [x] 3.4 Test: a test whose declared waits or expected time pass five minutes fails unless it is listed with its split
- [x] 3.5 Each test declares only the waits its check really makes: Headset holds each run 2 seconds, Play on a sleeping headset and Headset stereo photos hold none, and Mode, Render variants and WebXR Hands count their repeated holds and takes
- [x] 3.6 WebXR Hands keeps the Browser run it opened open for the hands recording

## 4. Debug module spec

- [x] 4.1 Between tests the run control shows Start with Next step disabled, and the window names the first step with no preparation checklist
