## Why

After `rebuild-changed-part` a plugin-file Rebuild still spends about 19 s in application components (today's
median on the benchmark machine), although only one package is built (1.9 s). The rest is the frozen install of every
importer of the lock file into a new generation (about 9 s: a full SHA-512 scan of the package store, pnpm copying
161 MiB / 9,221 files, a walk of all of them), the plan and input fingerprints computed twice at the start, and an
output check that walks the generation twice and recomputes the inputs that were rechecked a second earlier.

Reusing the previous generation's `node_modules` is not cheaper: pnpm's junctions name the old generation by absolute
path, the old generation is in use by the running services, and copying it takes 10.6 s against pnpm's 4.6 s.
Installing only what the components use is: 1.6 s and 2,871 files.

## What Changes

- A component rebuild in `units` scope installs only the plugin packages and the workspace packages they depend on
  (`pnpm install --filter <plugin>...`), offline from a complete store, still frozen against the whole lock file,
  with scripts disabled and files copied. An incomplete or damaged store, and `whole` scope, install everything as
  today.
- The component rebuild computes the workspace plan and the input fingerprints once and passes them on.
- The output check fingerprints the generation, then rechecks the inputs once, instead of rechecking them twice.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: what a component install puts into a generation.

## Impact

- `packages/control-panel/src`: `embedded-inputs.ts` (install arguments), `embedded-workspace.ts`
  (`runEmbeddedWorkspace` takes a plan and inputs), `service-artifacts.ts` (one plan, one recheck).
- Generations made in `units` scope hold no `node_modules` for apps; nothing reads them there (`rebuild-changed-part`
  D2). Receipts and store markers keep their format. `build:embedded` and `test:embedded` are unchanged.
- Builds on `rebuild-changed-part` (#156).
