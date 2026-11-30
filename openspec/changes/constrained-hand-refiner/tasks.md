# Tasks

## 1. Importable fixed-length hand model and pure API

- [x] 1.1 Add package-local readonly frame, state, anatomy, pose and discriminated result types plus the dedicated runtime subpath export; verify direct import works without renderer/device/model dependencies using a focused entry test.
- [x] 1.2 Implement 26-parameter bilateral FK, authored scaled defaults, fixed palm/base offsets and thumb-specific joint limits; verify all 20 bone lengths within 1e-9 m and independently specified open, fist, pointing and opposition fixtures.
- [x] 1.3 Document API units, capture-clock contract, explicit unavailable results and exact-output-only scope in the runtime README; verify the documented import in the entry test and deep-freeze/repeatability tests.

## 2. Stable anatomy, evidence and bounded immutable state

- [x] 2.1 Add one-time default scale seeding and bounded fully supported calibration windows with frozen accepted lengths; verify stable larger/wider hands calibrate and noisy, partial or jumping windows do not.
- [x] 2.2 Implement internal trust from score, adjacent-length consistency, palm/neighbour-compensated isolated jumps, predicted distance and support age without rewriting scores; verify zero-score garbage has no measurement/calibration influence and rejected evidence does not refresh support.
- [x] 2.3 Add capture-time admission, identity/side/source/epoch/geometry resets, switchable wide hard limits without a typical-pose penalty, required caller grace up to 400 ms and explicit expiry; verify immutable prior state, duplicate/backwards clocks, fresh-epoch clock restart, limit-mode reset and 0/250/400-ms expiry boundaries.
- [x] 2.4 Add observed/corrected/held provenance, finite raw residuals and null unknown residuals; verify aligned 21-joint metadata and document provenance versus acquisition evidence and caller reset responsibilities.

## 3. Robust causal palm and finger fitting

- [x] 3.1 Add weighted closed-form proper-rotation palm registration with 8-mm Huber reweighting and degeneracy checks; verify known rigid transforms, bilateral reflection, coherent fast turns, corrupt anchors and cold/warm unsupported palms.
- [x] 3.2 Add bounded parameter-velocity prediction, age-decaying pose priors and a separately switchable rigid-aligned previous-shape term; verify independent ablations, rigid-motion invariance, no future access or delay buffer, stale support expiry and fresh coherent evidence overriding an inaccurate prediction.
- [x] 3.3 Add warm-started four-angle finger damped least-squares solves with numerical Jacobians, bounded retries, joint-limit projection and finite best-candidate fallback; verify clean model recovery, strong articulation, opposition and individual teleport/drop/jump regressions with exact bones.
- [x] 3.4 Document solver limits and calibration transition behavior; verify runtime usage examples invoke only the standalone solver and no ingress, live SDK filter, gesture or mesh wiring is changed.

## 4. Pluggable motion regressions and isolated CPU runner

- [x] 4.1 Add reusable deterministic FK motion fixtures at 30/60 Hz for both sides and each required pose/fault independently and combined; verify and report corrected truth RMS and fingertip error improve over noisy/corrupted raw inputs with limits and shape consistency on and off without relying on one pooled teleport statistic.
- [x] 4.2 Add cross-sequence clean fast-motion acceptance with at most 3-mm RMS after initialization and lag below one capture interval, plus provenance/reset regression coverage; verify with the focused hand-refiner test file only.
- [x] 4.3 Add an explicit warmed CPU runner with pregenerated inputs, cold/calibration/steady-state mean and P50/P95/P99 cost per hand per frame, runtime/CPU and sample counts; verify runner output and record actual measurements with reproducible commands in the runtime README.
- [x] 4.4 Check the dedicated export and existing standalone entry contracts with targeted tests and validate this OpenSpec change; document known expressivity and synthetic-only accuracy limits without claiming live-pipeline or real-camera results.
