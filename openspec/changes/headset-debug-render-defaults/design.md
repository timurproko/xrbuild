## Context

The Debug Tests engine copies the selected app and seeds the new project's Run settings from the selected platform's snapshot. Headset Run uses the copy's headset settings for Dev server and Built. Embedded Headset package also builds from the copy's headset settings. The WebXR Hands recording test uses Headset settings for its Quest lanes and switches to the independent Browser slot for its Browser step.

## Goals / Non-Goals

- Set Render scale and Anti-aliasing in one place before the disposable app starts or builds. Ordinary and future headset tests inherit the defaults without declaring them.
- Keep Foveation and all other ordinary test settings as they were. Let tests of Render scale or Anti-aliasing own their comparison values.
- Do not change the normal headset launch path, saved app settings, wearer questions, comparison lanes, Foveation profiling or test thresholds.

## Decisions

- Overlay only the two Render values while seeding the disposable copy's headset settings. Do not write to the selected app or restore by overwriting its settings later. Use the existing copy disposal and interrupted-run recovery paths.
- Give Render comparisons an explicit opt-out at the shared preparation boundary. Headset Render variants is the only current opt-out. It keeps its startup and live settings for every step, including Auto and the Foveation lanes that test three.js's copy path. Do not add a per-test setting for the ordinary case.
- Apply the same defaults to all Headset VR and MR lanes, including the native VR reference. Leave reports and verdict logic unchanged and document that comparative frame times, missed frames, switch timings and first-draw timeouts can reflect the higher load.
- Verify the shared defaults, comparison exception and cleanup at the settings/launch boundary using a disposable workspace. Check the settings used for Headset Run and the package build before any device or signing step. Exercise successful completion, failure and Stop and assert that the original saved Render values do not change. Check that non-headset settings and Foveation are not overwritten. Use hosted CI first; no live Quest or signing access is part of this check.

## Risks / Trade-offs

- The higher load can affect timing. No timing test is exempted; comparisons at 200% and Anti-aliasing On should not be read as if they were taken with the previously saved settings.
- Testing the admitted settings does not measure frame rate or prove a visual difference on a Quest. No panel view changes, and no headset image is claimed without a device test.
