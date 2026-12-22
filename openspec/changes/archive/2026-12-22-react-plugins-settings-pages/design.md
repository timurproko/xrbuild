## Approach

Follow the Apps shell: the controller builds a model and publishes it into a store slice; React components read it. A page redraw publishes with a new epoch, so controls are rebuilt as `innerHTML` rebuilt them. The pure rules live in `plugin-model.js`, which the controller and the components both import.

Typed configuration that is not saved yet is kept outside the page's inventory and read through one subscription, so the Not saved label and the Saving spinner follow typing without a redraw. Choice options are requested by the controller when the model is built, never while drawing.

The settings forms are drawn without wrapper elements, so the DOM that browser tests and plugin extensions select stays as it was. The sign-in row string builder stays for the design gallery, which has no import map; a unit test keeps it equal to the React row.

## Verification

Render components to static markup in unit tests, and exercise the pages in Chrome with disposable workspaces: plugin list and sort, detail, switches, configuration save, filters and Theme.
