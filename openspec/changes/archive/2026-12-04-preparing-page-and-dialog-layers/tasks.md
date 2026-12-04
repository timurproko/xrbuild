## 1. Preparing page on the panel port

- [x] 1.1 Add the temporary loopback server and its page to `tools/dev-panel/`, serving the design system files and the Loading card markup
- [x] 1.2 Start it in the launcher after the port check and close it, with its connections, before the panel server is spawned
- [x] 1.3 Cover serving, the content security policy and the close-before-spawn handoff with a test

## 2. Step and file count

- [x] 2.1 Add the optional `progress` callback to `prepareDevSnapshot` and call it per copied file
- [x] 2.2 Publish the latest step and the file count through the state endpoint and render them on the page
- [x] 2.3 Cover the callback and the published state with tests

## 3. Handoff and failure

- [x] 3.1 Reload the page into the panel when the address stops answering as preparing, keeping the requested path
- [x] 3.2 Publish a preparation failure, keep it readable for a waiting page, and show it on the page
- [x] 3.3 Cover reload and failure with a browser test, and describe the page in `docs/development.md`

## 4. Shared layers module

- [x] 4.1 Move the combined picker, empty note and both section mounts from `hands.js` and `hands.html` into `hands-layers.js`
- [x] 4.2 Scope the layer styles to the module's container class instead of the Hands page panel
- [x] 4.3 Keep the existing Hands page layer tests passing against the shared module

## 5. Layers tab in the Hands dialog

- [x] 5.1 Mount the shared module in the dialog with the preset or running-copy requests and the dialog's write queue
- [x] 5.2 Rename the tab to Layers, remove the rule that hides the picker and remove button, and let the Display row follow layer changes
- [x] 5.3 Cover adding and removing a filter and a hand mesh in the dialog with a browser test
