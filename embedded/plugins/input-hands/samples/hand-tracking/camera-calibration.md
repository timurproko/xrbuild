# Camera-to-camera calibration contract

This file documents the stored calibration format only. The Cameras page that produced these results is removed; existing files and saved results remain readable.

## Fit

The solver uses Horn absolute orientation with a bounded symmetric Jacobi eigensolve. It fits a proper rigid transform,
not scale, reflection or shear. Held-out metric and pixel residuals do not participate in fitting. Existing limits are
15 mm RMS, 30 mm maximum distance and 8 px reprojection RMS. Failing or missing evidence yields a provisional result,
never an identity fallback.

## Output and consumer obligations

`xrbuild-spatial-calibration` version 1 maps B RGB optical points into A RGB optical metres:

`pA = rotationRowMajor * pB + translationMeters`

Axes are camera optical (+X right, +Y down, +Z forward), not panel/app axes. Bind the result to both native serials,
exact profiles, intrinsics/extrinsics, depth scale and source metadata hashes. Scalar target/evidence hashes, held-out
residuals and qualification fields are part of the validated format. Import recomputes the fit and rejects forged
transforms, qualification or `fusionEnabled:true`; unowned fields are discarded and signed-zero metadata survives round trips.

The format declares `physicalValidation: operator-required`, `temporalAlignment: null`, `fusionEnabled: false`.
It is not a synchronization certificate, app-hand offset, permission to publish input or an accuracy guarantee.
A future provider must check current source bindings and physical rig validity, and separately qualify timing.
SDK apps and the global Hands profile do not currently consume this transform.

## Storage

Saved results use `handtracking.fusion-calibrations.v1` in workspace `config/plugins/input-hands/preferences.json`, with up to
eight validated scalar records. Existing exports and keys remain readable and are not migrated or deleted. No page in this
product creates new results.
