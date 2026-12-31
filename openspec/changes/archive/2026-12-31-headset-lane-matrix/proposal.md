# Proposal

## Why

The Headset VR and MR test covers only the cable with the Dev server, so a person must change settings by hand to compare the other lanes, and it records no frame times.

## What changes

- Run every lane (Cable and Wi-Fi, XR Build Dev and a test-only manual Meta Browser entry, Dev server and Built) from one Debug Tests test, each as a step.
- Switch VR to MR and back by itself in each lane and write the Run settings back afterwards.
- Log frame-time percentiles, missed frames, refresh rates and a native VR comparison in one log, and name each skipped lane.

## Capabilities

### Modified capabilities

- `pc-checks`: The Headset VR and MR lane matrix.

## Impact

The Debug Tests catalog, the PC check engine, one test-only launch option in the panel and one test-only marker the runtime reads in a disposable copy.
