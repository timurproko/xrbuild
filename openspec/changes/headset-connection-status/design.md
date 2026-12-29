## Context

The browser replaces its entire last status with a disconnected value when its request fails. The server produces one answer from ADB inventory, browser availability and an optional development runtime check; the browser can time out even when inventory has already found a usable cable transport. Play independently reads the cable inventory once. The screenshots do not prove which of these paths occurred on the affected PC or whether there was a physical USB drop.

## Decisions

- Treat a timeout or temporary missing or offline cable listing as inconclusive until a bounded fresh read. Use the same cable inventory policy for status and Play admission; Play still acts only on a fresh, authorized, unambiguous transport. No cached device is an authority for launch, and neither read ever substitutes Wi-Fi for Cable.
- Keep basic connection and power reporting within the polling budget. Optional runtime verification must not turn a verified link into Disconnected or make an unknown runtime look missing, and must never carry an offer between selected devices. If a browser request itself fails, carry the last confirmed state for at most a bounded confirmation window on the same connection. Surface persistent failures and confirmed absence; do not retry an authorization failure or ambiguity.
- Use the selected cable device's read-only power signal. Reuse the Wake on Play power reader once available rather than adding a second parser. Unreadable power is not evidence of sleep. Render only confirmed sleep as the warning-tone Asleep badge in the existing Run row. Play stays available if the cable is otherwise usable; wake and Wi-Fi behavior remain owned by their existing paths. A status poll never sends a wake command.

## Validation

Use the existing ADB fixture and recorded Android response formats to cover a brief cable loss, a persistent loss, an authorization refusal, and a Play admission following a brief loss. Check the browser against the real Run row for Connected, Asleep and Disconnected and the matching Play affordance; capture a Chrome still for the changed pill. The two reported screenshots are the Before references. Hosted CI runs the affected checks; record a regression failure against the old behavior before offering to merge. Verify affected-PC behavior separately through the existing PC checks once the code and capable check are available; a fixture does not establish a hardware cause.
