# Tasks

## 1. Comparable replay variants and skeleton metrics

- [x] 1.1 Add copied raw and default SDK adapters plus an explicit-state pure correction seam; focused tests demonstrate a third dummy variant, fresh state per scenario, immutable inputs and unchanged SDK replay results.
- [x] 1.2 Add stillness/display-lag metrics matching replay.ts with coverage and all 20 per-track bone CV results; focused tests cover exact formulas, edge enumeration, gaps, missing support and empty sets.
- [x] 1.3 Add speed-qualified angle-jump counts, sizes and settings; focused tests distinguish rigid motion, isolated jumps and degenerate geometry.
- [x] 1.4 Document metric/reference definitions and correction adapter usage in developer documentation; examples match exported test-side interfaces and identify the reference as recorded provider data.

## 2. Seeded faults and clean-reference recovery

- [ ] 2.1 Add independent seeded fingertip, dropped-joint, unsupported-garbage, whole-finger and whole-hand scenarios with schedules; focused tests cover reproducible seeds, different seeds, all durations, exact offsets and unchanged fixture inputs.
- [ ] 2.2 Add affected/all-joint clean-reference error, same-variant excess and bounded recovery with explicit missing/unrecovered/censored states; focused tests cover identity correction, lingering corruption, missing output and short tracks.
- [ ] 2.3 Document default fault parameters and recovery thresholds/window in developer documentation; examples expose skip reasons and distinguish ordinary lag from fault-induced deviation.

## 3. Readable and machine-readable benchmark output

- [ ] 3.1 Add the explicit offline CLI with both fixture defaults, seed/lead/dropout options, a readable comparison table and versioned JSON; focused CLI tests check valid options, nonzero invalid-option errors and deterministic parseable output consistent with the table.
- [ ] 3.2 Document runnable commands, per-bone/fault result interpretation and measured raw-versus-SDK baseline numbers for both fixtures; execute the benchmark after approval and preserve reproducible JSON outside tracked source.
- [ ] 3.3 Run only the new focused benchmark tests and packages/sdk/test/hand-signal.test.ts; record exact commands/results and baseline values in the implementation handoff without changing runtime files or waiting for CI.
