# Tasks

Approved capability implementation: do not wait for PR #182. Honor Custom `app.json` → `headset.startMode` on current main, add its compatible preset backend contract, and leave all field/tag UI to its owner. All four combinations remain required. Deliver the synthetic diagnostic and panel on port 5195; device acceptance stays open until the owner's check.

## 1. Headset run values validate, retain and freeze start mode

- [x] 1.1 Extend the manifest Headset settings and Headset run-preset parser with optional `startMode: immersive | framed`, resolving absence to Immersive while retaining input-only types; cover valid/invalid values and old records in focused projects/run-preset tests.
- [x] 1.2 Preserve the field through preset add/overwrite/read, Custom application and selected-preset package resolution; prove the selected preset wins over manifest Custom and that changing Embedded never changes it.
- [x] 1.3 Add additive portable `headsetStartMode` staging/target metadata from the same frozen effective run snapshot; cover older callers, deep freezing and exclusion from native-host/ordinary Browser runs in packaging tests.
- [x] 1.4 Document the shared storage and API contract in packaging docs; check the UI owner's declared field/tag paths use the agreed key without editing their UI in this task.

## 2. Content adapters independently deliver bundled or published assets

- [x] 2.1 Extract content-source resolution from project-shell selection, preserving online publication admission and exact app/source inventory membership; exercise both descriptors and publication failures in focused packager tests.
- [x] 2.2 Implement generated APK-local serving of the exact app inventory on loopback with bounded GET/HEAD, validated Host/namespace/path, correct MIME and no source-export or arbitrary-file access; run executable generated-server tests for valid bytes and adversarial requests.
- [x] 2.3 Implement readiness before navigation, foreground service ownership, explicit Stop, launch replacement and bounded idle cleanup without activity-pause shutdown; test foreground handoff, resume, stopped/replaced sessions and failure cleanup.
- [x] 2.4 Document local-content lifetime, offline first-launch semantics and service prerequisites in the integration README; prove online mode starts no server and local misses never fall through to published content.

## 3. One mode-aware browser shell packages all four combinations

- [x] 3.1 Explicitly provision the pinned mode-capable public helper/generator and transitive offline caches through consent-based setup, with license/provenance checks; test missing/changed capability guidance without changing signing or ownership modules.
- [x] 3.2 Generate one common launcher using the selected content descriptor, with immersive versus windowed manifest/application mode and the helper's actual browser route; test both modes with both content sources and explicit missing-browser diagnostics without silent fallback.
- [x] 3.3 Compose the layers in mobile-build and retain existing asset merging, source inclusion, alignment/signing boundaries, hash verification and output protections; run focused existing asset and core-pipeline regression tests.
- [x] 3.4 Compile/link all four generated synthetic projects with explicitly supplied native tools and inspect their APK binary manifests/resources with AAPT2; assert mode/category, referenced strings, content URL/service configuration and payload membership, plus routing tests against the actual pinned helper.
- [x] 3.5 Compile the common generated launcher/service in a synthetic offline Gradle build using fixture identity resources, not personal keys; report required tools and actual command results instead of counting mock APKs as native compilation.
- [x] 3.6 Deliver the one-build Embedded + Immersive diagnostic and the exact offline cold-launch/resume/Stop instructions from design.md; require the owner's recorded successful check before claiming local immersive device acceptance, otherwise report that acceptance as blocked.
- [x] 3.7 Update the headset integration README with the four-combination matrix, reviewed toolchain update and device-evidence limits; confirm no signing/ownership implementation was changed.

Device acceptance is still open: the diagnostic APK and panel are delivered for the owner's check, not a claim of tested headset rendering, trust or activation.

## 4. Runtime startup follows the frozen Headset run mode

- [x] 4.1 Convey Immersive/Framed through the generated neutral launch query, preserving the canonical online route separately; cover both modes, content sources and conflicting source auto-entry options in runtime launch-contract tests.
- [x] 4.2 Gate both initial entry and session-grant callbacks with Framed, retain explicit Enter and coalesce automatic requests; exercise supported, refused and duplicate session paths in focused runtime WebXR tests.
- [x] 4.3 Stamp a neutral startup-policy capability marker on current publications and check it before online packaging; test older/missing markers with republish guidance and two presets using the same updated publication without another publish.
- [x] 4.4 Prove unmarked Browser and native-host Desktop behavior stays unchanged, and document why a marked browser page intentionally shares the entry path; update runtime docs and the root README without adding App Settings or Build controls.
- [x] 4.5 Run only touched-area tests and CI-critical type/name checks, pinned strict OpenSpec validation and delivery final-body checks; record commands, known capability gaps and exact published revision before implementation handoff, without a full local suite or device access.
