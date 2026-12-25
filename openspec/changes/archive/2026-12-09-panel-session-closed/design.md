## Context

Every panel page mounts the status bar (`ui/features/console/status-bar.js`). It polls `/api/panel`, `/api/host` and
`/api/update/available`, and on a lost live stream or a failed poll it asks `/api/preparing` whether the server went
into preparation (`followPreparation`). A failed read is ignored today, so the last known maintenance state stays.
Restart (`restartPanelInPlace` in `ui/features/shell/navigation.js`) treats a request that gets no answer and no preparation as a
failure and shows the browser's error text.

## Goals / Non-Goals

**Goals:** a page tells the person its panel stopped, offers no action that needs the stopped server, and recovers by
itself when the panel is back.

**Non-Goals:** starting a stopped panel from the page (a page cannot start a process); server changes; a separate page
or route.

## Decisions

- **When a session counts as closed.** After a lost stream or a failed poll, the bar reads `/api/panel` and
  `/api/preparing`. When neither answers, it reads again after a short pause (about 1.5 s) so a brief hiccup or the
  moment between an old process and the preparer is not reported. Still nothing, and no restart or preparation
  followed by this page: the session is closed. A preparation that answers is followed as today.
- **The dialog.** It reuses the existing progress dialog layout (`xrb-dialog xrb-progress-dialog`) with an icon where
  the spinner sits: a new `power` icon in the shared icon set, in the muted tone. Title "Session closed"; description
  "The panel at <address> stopped. Start it again, then reload this page."; buttons Close and Reload (primary).
  Escape closes it like Close.
- **After Close.** The status bar's maintenance items are replaced by one muted Session closed item that opens the
  dialog again; the page itself stays readable.
- **Coming back.** While closed, the bar reads `/api/panel` every two seconds. The first answer reloads the page, as a
  finished restart does; a preparation that answers first is followed.
- **Restart.** A Restart request that gets no answer and finds no preparation hands over to the same closed state,
  instead of Restart failed with a network error. An HTTP refusal from a running panel is still reported as it is.

## Risks / Trade-offs

- A panel that answers slower than the pause during heavy load could briefly show Session closed; it then reloads by
  itself as soon as the panel answers, so nothing is lost.
- Background tabs keep polling every two seconds while closed; the poll stops when the page reloads or is closed.
