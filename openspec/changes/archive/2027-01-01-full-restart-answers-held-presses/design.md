## Context

During any restart the front stops sending requests to the old worker and holds new ones in `waiting`. A warm restart then sends them to the replacement worker. A full restart, taken when the front's own files changed, closes the front instead: `close()` cleared `waiting` and closed every connection, so a held request got no answer. A new front starts in a new process, and in the development launcher only after the old one has exited.

## Decisions

- Held presses are answered, not handed on. A request other than GET, HEAD or OPTIONS still held when a full restart closes the front gets `503` with `details.code` `restart-undelivered` and `connection: close`, before the server closes its connections. The front waits up to a second for those answers to be sent.
- Presses are not forwarded to the new panel. It starts in another process, in the development launcher only after the old one exits, so the old front cannot wait for it. A forwarded request would also reach the new panel from XR Build itself instead of the browser, so actions that find the requesting browser, such as Play in Browser and Debug Test starts, would name the wrong program. The page already never repeats a press across a restart.
- Reads, event streams and WebSocket upgrades close without an answer, as before: the page reads again and reconnects once the panel is back.
- The message and code live in `panel-availability.ts`, shared by the front and the page. `isRestartUndelivered` recognises the answer, as a page `ApiError` or an `Error` that carries its message, and `isPanelUnavailable` no longer treats it as the panel being away, so pages that stay quiet while the panel is away still show it.
- `report()` in the Apps API shows one `warn` toast with a fixed id, so several held presses read as one notice.
- Rebuild's restart follow treats the answer to its own Restart request like the restarting answer and follows the restart. The plain Restart control keeps its generic failure toast, which now names the clear message.

## Risks

- A page that swallows a request's error still shows nothing for that press; it is no worse than before.
- If the page reloads after the restart, the notice goes with it.
