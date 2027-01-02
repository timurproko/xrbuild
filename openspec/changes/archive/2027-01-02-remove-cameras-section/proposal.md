# Remove the Cameras section

The Cameras section (`/calibration/`, in the product menu as Cameras) is broken and out of date. This change removes its
menu item, page, routes, prerender rule, the camera-calibration plugin export and its tests and documentation.

Kept: the Hands provider and recording tools, the native-rebuild export and camera bridge (retained sources and tests use them), the scalar calibration format and reader, reading of existing saved
results and exports, the `handtracking.fusion-calibrations.v1` preference key, the fusion code and the native tracker's
Calibration data path setting. An old `/calibration/` address opens Apps.
