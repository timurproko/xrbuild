## Approach

status-bar.js and console.js keep the state, polling, live events and public API. They publish a view model to React components under `ui/react/console/`, which draw the same ids, classes and data attributes. The rebuild dialog keeps its controller and draws its markup with React.

The views load through `console-views.js`, whose top-level await imports the React modules in a browser. Node tests that import these modules for pure helpers get no views. Pages need only the React import map; a Node test checks every page that reaches the views has one.

The console tabs are a keyed list that never reorders, so the shared tab-reorder enhancer can move tabs in the DOM without React moving them back. Debug board, plugin tab panels, toolbars and strips are imperative islands inside the React tree.

## Verification

Run the status bar, console, rebuild dialog and job log browser tests in Chrome on disposable workspaces; hosted CI runs the full suite.
