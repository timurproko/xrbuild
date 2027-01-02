# Tasks

## 1. Panel section

- [x] 1.1 Remove the Cameras menu item, page, routes, prerender rule and calibration tools from the control panel.
- [x] 1.2 Redirect `/calibration/` to Apps.
- [x] 1.3 Update the panel's route, navigation and prerender tests and fixtures.

## 2. Plugin and retained code

- [x] 2.1 Remove the input-hands `camera-calibration` export and the section-only tools and tests.
- [x] 2.2 Keep the `native-rebuild` export and the camera bridge, since retained tests and package scripts use them.
- [x] 2.3 Keep the calibration fit functions, marker module and fusion helper that retained code uses.

## 3. Specs and docs

- [x] 3.1 Remove the camera-calibration capability requirements and the Hands calibration boundary from the specs.
- [x] 3.2 Update product docs and the delivery test lists.
