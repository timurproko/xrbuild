# Tasks

Scope explicitly narrowed to the native-help slice after review. One task group matches the PR's single Implementation outcome. Original outcomes 2–5 are deferred, not completed by this change.

## 1. Native help opens only the immutable declared HTTPS destination

- [x] 1.1 Add strict optional native helpLink parsing with bounded caption/HTTPS metadata; neutral shared/native corpus tests cover unknown keys, unsafe syntax, excessive values and unchanged omission behavior.
- [x] 1.2 Add null-operand open-help dispatch behind existing browser/main-frame/document/renderer-process/nonce checks and a narrow system-browser opener; real CEF injected-opener tests reject absent help, renderer targets and foreign/stale contexts without navigation/popups.
- [x] 1.3 Close uncommon-host validation differences with conservative IDNA/IP checks, extend the corpus with the review's 463 cases and explicit retained refusals, and verify zero native over-acceptance without weakening shared validation.
- [x] 1.4 Enroll independent native-help regression fixtures, document the narrowed acceptance boundary and run fresh native builds/tests plus full CI dispatch for complete control-panel/Desktop coverage; no-help parser equality and existing native picker/store/dialog regressions must pass.

## Workflow follow-up

- The coordinator explicitly authorized removing original outcomes 2–5 from this PR. They require a new PR after native help and the shared dialog merge; proposal.md and design.md retain their full follow-up scope.
- Deferred outcome 2: packaged no-Cancel/disabled stationary Install and recoverable X/Escape/app-exit cancellation, preserving panel defaults and shared layout.
- Deferred outcome 3: reviewed native artifact/Desktop/station-style target enrollment, complete local closure in both Embed modes and final-artifact readback. Unsupported production paths remain fail-closed here.
- Deferred outcome 4: Desktop-native export with exact destination-bound first-party resource/tool/configuration provenance and extracted ZIP/launcher acceptance.
- Deferred outcome 5: real built-package first-run acceptance for skeleton responsiveness, picker defaults/filter, install/activation, cross-app reuse, tamper repair and close/quit/crash recovery, plus integration CI enrollment.
- Private installer/hardware, different-account and proprietary-data measurements remain separate; neutral native fixtures do not certify them.
- Delivery automation owns promotion/finalization; never mark ready or merge. Stop task-owned processes and report immediately after publication without awaiting CI.
