## Context

The status bar shows one working label with a spinner (`data-status-working`): `Rebuilding...` or `Updating...` while that maintenance job is queued or running, standing in the place of the Rebuild or Update item, which hides. A source export is a job of its own kind (`source-export`) that overlaps no other job: started while another runs, it waits in the queue, and a job started while it runs waits behind it.

## Decisions

- **One working label.** `Exporting...` uses the same label element, spinner and tooltip pattern (`Source export is running: Jobs shows its progress`), so the bar never shows two spinners.
- **No item's place.** An export is not maintenance: Rebuild or Update stays on offer beside `Exporting...` when needed, as before the change. Only a queued or running Rebuild or Update hides its item.
- **The running job names the label.** A running export outranks a Rebuild queued behind it, which is not running yet; a queued export behind a running Rebuild or Update leaves that job's label. The bar reads whether the export is the running job from the console's job feed, which it already reads for the other labels.
- **Heading text only.** The FPS section keeps its class (`adaptive-fps-settings`), heading id and component name, which tests and styles read, and every saved key.
- **Plugin boolean settings use `Field` and `Switch`.** The plugin page saves a boolean setting by reading the checkbox input's `checked`; `Switch` is that input with `role="switch"`, so saving is unchanged. The rule stretching it across the grid goes.

## Risks

- A person who wants a Rebuild during an export can still queue it from the bar, and the bar keeps saying `Exporting...` until the export ends.
