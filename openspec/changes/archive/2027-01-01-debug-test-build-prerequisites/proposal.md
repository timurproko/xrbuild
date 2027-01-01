## Why

Debug Test installs became Prerequisites before Play, but builds did not: a test that needed a current host, hand tracker, camera recorder, bench:hands command, Ascendis build or Smoothing still started and then stopped after Play with a step telling the person to use Rebuild or Update. Setup a test needs belongs before Play. The Prerequisites rows also drew a larger Install button than the Hands page's layer Install, install windows named their job in the title instead of saying Installing, and a notice about the chosen app sat in Prerequisites, away from the App dropdown that fixes it.

## What Changes

- Every Debug Test that needs a current host, hand tracker, camera recorder, bench:hands command, Ascendis build or Smoothing lists it under Prerequisites, with Rebuild or Update on a missing row. The row runs Rebuild or Update as the panel menu does, in the same window, and the rows are read again when it ends. Play stays disabled with a short reason until each is ready, and the start reads them again.
- The console and command-line checks keep their own checks and messages after Play, for runs without the page.
- Every button in Prerequisites rows is the setup button the Hands page's layer Install uses, so rows keep one height and their right edges line up.
- Every window that installs something reads Installing while it runs, with its current step in brackets when the install reports steps, as Updating does, and Installed, Install failed or Cancelled when it ends. The line below names what is installed.
- A job Cancel stopped never shows a success title: Rebuild, Update, Run, build, export, publish and install windows, and the pop-up Rebuild and Update leave, read one shared Cancelled.
- A notice about the chosen app sits in Run, right below the App dropdown or the installed package test's Installed Windows app, and Prerequisites holds only what must be installed, built, connected or ready.
- Prerequisites folds from a chevron, remembered, and its folded heading shows "X of Y Ready" with at most one state to act on, such as Disconnected. Play waits for a Quest as the Apps page's Play does; an asleep Quest does not hold it, as Play wakes it.

## Capabilities

### Modified Capabilities

- `debug-module`: Debug Test builds are Prerequisites before Play; Prerequisites row buttons are the setup button; Prerequisites fold to a summary; notices about the app sit below the App dropdown; Play waits for a Quest.
- `control-panel`: Install windows read alike; a cancelled job reads Cancelled.
- `hands-module`: the hand mesh install window reads Installing with its steps.

## Impact

Control-panel Debug Tests page and its server routes, the pc-checks engine's build readers (shared with the panel), the panel's install windows and their Design section samples, with unit, server and Chrome tests.
