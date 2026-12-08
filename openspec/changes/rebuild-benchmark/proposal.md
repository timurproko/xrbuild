## Why

One Rebuild in a development workspace takes about 69 s and is followed by a panel restart. Reconstructed from the
file timestamps of one real Rebuild, 26 s go to application components (copy, a full package download, every
package build, output verification) and 43 s to the host step, although no host source had changed. The job log
does not say how long any step took, and no repeatable measurement exists. The follow-up changes that skip
unchanged work and rebuild only the changed part need measured numbers before and after, as the package build
speed-up had (#141).

## What Changes

- Every Rebuild step and its main parts write their duration to the job log, and the job ends with one summary
  line of the total and the time per step.
- Add a benchmark that drives the real Rebuild recipe over a disposable copy of the core inputs for five cases:
  first build, nothing changed, one plugin file changed, one app file changed, one host source changed.
- Record the baseline results in `design.md`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Rebuild reports how long each step took.

## Impact

- `packages/control-panel/src`: `preparations.ts`, `panel.ts`, `embedded-workspace.ts`, `service-artifacts.ts`,
  `host-build.ts`, `jobs.ts`.
- `packages/control-panel/test/fixtures/rebuild-bench.ts`: the benchmark (not part of the test suite).
- No change to what Rebuild does or to any receipt, fingerprint or lock.

The visual overview of all three rebuild speed steps, with the measured timeline and the risk table, is
`overview.html` in this folder (open it in a browser).
