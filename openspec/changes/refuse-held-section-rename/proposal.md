## Why

Renaming an Apps section renames its folder under `projects/`. On Windows the rename fails while another program keeps a file in that folder open. A brief hold is now retried for about 0.7 s, but a longer one, such as a terminal, editor or dev server open in the folder, still made the save answer HTTP 500 with the raw EPERM message and both folder paths, shown in a Something went wrong dialog. Moving one project in the same situation is refused with a reason.

## What Changes

- A section rename whose folder is still held after the bounded retry is refused with HTTP 409 and the message "Another program is using the <section> section folder (a dev server, terminal or editor). Close it and try again."
- The Apps page shows it in the Not saved notice it already shows for refused layout saves, and the section keeps its old name.
- The folder and the saved layout stay as they were. Other rename errors are not changed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: a section rename the panel cannot make because its folder is in use is refused with the reason.

## Impact

`packages/control-panel/src/layout.ts` and `packages/control-panel/src/projects.ts`, and a layout test. No route or page change: the layout route already answers a refused move with 409, and the Apps page already shows that answer as a Not saved notice.
