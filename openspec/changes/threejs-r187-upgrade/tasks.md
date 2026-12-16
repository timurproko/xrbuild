# Tasks

## 1. Aligned three.js r187 WebGL dependency closure

- [x] 1.1 Align three.js and its typings at `0.187.0` across root and embedded manifests/locks, runtime peers and managed app refresh, templates and standalone copies; check frozen install and assert one module identity for app, runtime, addons and Fiber/drei consumers.
- [x] 1.2 Migrate affected WebGL APIs, vendor module routes and shader hooks; retune migrated shadow filters only where needed. Add or update focused browser coverage for glass/transmission, custom GLSL, icon/Hands imports, mono, orthographic, SBS, Auto/Off/MSAA/FXAA/SMAA and the Fiber facade. Record handled breaking changes and non-applicable deprecations.
- [x] 1.3 Exercise canonical template and embedded sample Desktop and Source ZIP builds (including relocated frozen rebuild) and the existing publication/immersive bootstrap fixture. Distinguish fixture-native and simulated WebXR checks from installed hardware acceptance.

## 2. Quality and ambient occlusion choices across runtime and delivery

- [x] 2.1 Extend the shared manifest/launch/stamp contract and the runtime profile and subscriptions; cover unset legacy choices, invalid values, precedence, resetting, explicit Off and explicit 100% in focused resolver/serialization tests.
- [x] 2.2 Add the Render controls using existing design and read-only behavior. Extend idle save, authorized temporary update/poll and stop/reset paths; cover reload, locked apps, live-to-idle behavior and stale-run rejection in focused panel tests.
- [x] 2.3 Carry settings across browser preview, native dev and built launch, self-contained packaging and publication without copying transient overrides. Exercise the produced URL or document metadata and document the runtime profile, override precedence and rebuild/re-publish behavior.

## 3. Opaque-only per-eye WebGL ambient occlusion

- [x] 3.1 Pin N8AO and lock its compatible peer closure, preserving the upstream licensing notice. Add lazy, eye-local Half/Full passes before the final output path; assert camera, depth, sizing, AA, render-state restoration and resource lifecycle in focused tests, including preserving borrowed depth and releasing the pass-owned atlas and copy material.
- [x] 3.2 Implement scene participation/protection for transparent and transmissive draws, UI, hands, cursor and custom layers. Assert that hidden and late-added transparent meshes cannot enable N8AO's own transparency path. Add a public deterministic scene regression for opaque contrast versus protected content in mono and off-axis SBS, and document the opt-out/participation contract and unsupported-path fallback.
- [x] 3.3 Keep the existing app-owned and immersive paths intact. Exercise Off, view and projection switches, size changes, rapid live edits and simulated XR enter/exit; check stale pass disposal and that no desktop AO is inserted into the immersive renderer.

## Regression proof for handoff

- Compare both reference lighting themes from the same frozen private app copy at baseline r170 and candidate r187, with AO Off and no quality preset. Capture welcome, molecule step, microscope 10×/40×/100× and intro at matching camera and fixed animation time, in mono and SBS: 24 before/after pairs. Explain any visible differences and re-capture core compatibility retunes. Keep private captures local.
- Retain repeatable GPU p50/p95 before/after tables at 1920×1080 per eye for the reference app and the embedded Hello Cube sample; record mono and aggregate SBS, then candidate Half/Full overhead separately with matched AA and scale. Do not substitute scout results for this revision comparison. Use disposable runs in ignored task scratch and stop all started processes before handoff.
- Include the manual device checklist in the PR description. Device acceptance remains pending until someone runs the 3D display and headset checks.
