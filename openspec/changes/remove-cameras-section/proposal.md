# Remove the Cameras section

The Cameras section (`/calibration/`, in the product menu as Cameras) is broken and out of date. This change removes its
menu item, page, routes, prerender rule, plugin export and its tests and documentation.

Kept: the Hands provider and recording tools, the scalar calibration format and validators, reading of existing saved
results and exports, the `handtracking.fusion-calibrations.v1` preference key, the fusion code and the native tracker's
Calibration data path setting. An old `/calibration/` address opens Apps.
