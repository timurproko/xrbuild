# Tasks

## 1. Immersive packaged apps

- [x] 1.1 Switch the generated project to Meta's helper, immersive app mode and the VR launcher category; fail the build when the generator output changes shape.
- [x] 1.2 Download the pinned helper only in the acknowledged Setup step, verify its digest on every build and share the fetch and dependency list with XR Build Dev.
- [x] 1.3 Warm the offline Gradle cache with the helper's dependencies during Packaging library Setup.
- [x] 1.4 Cover the generated manifest, the staged helper bytes, the update path and the build capability's read grants in tests.
- [x] 1.5 Offer Meta's helper as a Setup step that requires acknowledging its license, with one cache-only digest check shared by Setup and Build.
