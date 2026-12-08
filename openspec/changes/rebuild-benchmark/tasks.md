## 1. Rebuild reports how long each step took

- [x] 1.1 Measure each prepared entry in `PreparationList.prepare` and write its duration line, also when it fails or is cancelled, with tests.
- [x] 1.2 Write duration lines for the parts of `runEmbeddedWorkspace` and `rebuildCoreHost`, and the closing summary line of the Rebuild job, with tests.

## 2. A benchmark measures Rebuild in five cases

- [x] 2.1 Add `test/fixtures/rebuild-bench.ts`: a disposable core copy and workspace, the five cases, three runs each, a table of step times per case.
- [x] 2.2 Skip the compiling cases with a stated reason when the native toolchain or core dependencies are missing.
- [ ] 2.3 Record the measured baseline in `design.md`.
