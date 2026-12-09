## Context

`setupEmbeddedServices` (`service-artifacts.ts`) rebuilds application components: it computes the plan and inputs
(`componentInputs`), then `runEmbeddedWorkspace` (`embedded-workspace.ts`) computes them again, copies the snapshot
(`prepareEmbeddedSnapshot`), installs (`embeddedSnapshotRunner().install`), builds the plugin packages, rechecks the
whole input fingerprint, and returns; `setupEmbeddedServices` then walks the generation (`installedFingerprint`),
recomputes the plan and component inputs and walks the generation again.

### Measurements

Benchmark `XRB_REBUILD_SCOPE=units node packages/control-panel/test/fixtures/rebuild-bench.ts`, all five cases, three
runs, medians in seconds, at `225b8c14` (Intel Core Ultra 9 275HX, Windows 11 10.0.26300, Node v24.21.0, Defender
real-time protection off). The machine was about 2 s slower on case 3 than when #156 was measured (install 9.2 s
against 7.0 s), so before and after must come from the same session.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| checks | 0.0 | 3.4 | 2.9 | 3.1 | 2.4 |
| **application components** | 25.1 | — | **19.1** | — | — |
| component inputs | 2.0 | — | 1.4 | — | — |
| component plan | 1.8 | — | 1.4 | — | — |
| component copy | 2.5 | — | 2.3 | — | — |
| component install | 12.5 | — | 9.2 | — | — |
| component build (hand-tracking-input) | 1.8 | — | 1.9 | — | — |
| component input recheck | 0.5 | — | 0.7 | — | — |
| component output check | 2.9 | — | 3.0 | — | — |
| total | 266.3 | 3.4 | 22.1 | 3.1 | 57.2 |

Finer timing of case 3 with a scratch script calling the same functions (three runs, ranges):

| Part | Seconds | Notes |
| --- | ---: | --- |
| store damage scan | 1.9–2.5 | SHA-512 of every stored file (`packageStoreDamage`) |
| `pnpm install --offline` | 4.1–4.8 | of which 0.45 corepack start; 94 packages copied |
| post-install inspection | ≈ 0.6–1.0 | walk of 9,221 files, 783 directories, 242 links |
| `installedFingerprint` | 0.6–1.0 | stat walk; run twice in the output check and once per readiness check |
| generation size | 161.5 MiB, 9,221 files | 159.0 MiB of it in `node_modules` |
| raw `fs.cp` of `node_modules/.pnpm` | 10.0–10.6 | what reusing the old tree by copying costs |
| `rename` of `node_modules` | 0.04 | moving it |
| install filtered to the plugin packages | 1.6 | 30 packages, 2,871 files, 117.5 MiB in the generation |
| `installedFingerprint`, filtered generation | 0.18 | against 0.60 for the full one in the same run |

A filtered frozen install still refuses a lock file that does not match an importer it does not install
(`ERR_PNPM_OUTDATED_LOCKFILE` when an app manifest gained a dependency): pnpm checks every importer before it filters.

## Goals / Non-Goals

**Goals:** a cheaper component rebuild with the same safety: frozen lock file, scripts disabled, copied files only
(links only inside the generation, as the post-install inspection requires), the same store integrity scan, today's
path on any failure, and the #156 equivalence test passing.

**Non-Goals:** loading changed plugin code without a restart; changing app builds, `build:embedded`, `test:embedded`
or the native rebuild; changing the store scan (see Considered).

## Decisions

### D1. Components install only the plugin packages and their dependencies

In `units` scope `runEmbeddedWorkspace(…, { components: true })` passes the plugin packages of
`componentPackages(plan.packages)` to the install, which adds `--filter=<name>...` for each to the frozen offline
install. Only when the store is complete (`.xrb-store-complete.json` for this lock file) and passed the damage scan:
an incomplete store, a damaged store and a failed filtered install take today's path (renew the store, install
everything online once), so the complete marker keeps meaning "every package of the lock file is stored". `whole`
scope builds every package and installs everything, as today.

Why it is sound: with pnpm's isolated linker a package resolves only what it declares, plus the hoisted
`.pnpm/node_modules` of what is installed. Plugin packages and their workspace dependencies keep their whole closure.
Plugin files outside any package resolve nothing from `node_modules` today (the root declares no dependencies). Apps
are never read from the service runtime (#156 D2, held by its test). The lock file stays frozen for every importer.

Expected (case 3): pnpm 4.6 → 1.6 s, inspection and the two output walks about 1.2 s less; readiness checks (cases 2–4)
about 0.4 s less, because the generation they walk has 2,871 instead of 9,221 files. About −4.6 s on case 3.

### D2. One plan and one input fingerprint per component rebuild

`setupEmbeddedServices` already computes the plan and inputs; it passes them to `runEmbeddedWorkspace`, which then
skips its own `component plan` step. The copy still checks the snapshot against the live whole fingerprint
(`prepareEmbeddedSnapshot`), so a change between the two is still caught. Other callers (`build:embedded`,
`test:embedded`) compute them as today. Expected: −1.4 s on cases 1 and 3.

### D3. One input recheck after the output fingerprint

The output check fingerprints the generation twice (to catch a change while walking it) and recomputes the plan and
component inputs, a second after `runEmbeddedWorkspace` compared the whole fingerprint. The whole fingerprint covers
every component input, so the component recheck adds only that second. The component path takes the output
fingerprints first and the whole-fingerprint recheck once, after them; the generation is marked complete only after
both. Expected: −1.3 s on cases 1 and 3.

### Expected result

| | 1 first build | 2 | 3 plugin file | 4 | 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| application components | 25.1 → ≈ 22.4 | — | 19.1 → ≈ 11.8 | — | — |
| checks | — | 3.4 → ≈ 3.0 | 2.9 → ≈ 2.5 | 3.1 → ≈ 2.7 | unchanged |
| total | ≈ −2.7 | ≈ −0.4 | 22.1 → ≈ 14.4 | ≈ −0.4 | unchanged |

Case 1 starts with an empty store, so it installs everything (D1 does not apply); D2 and D3 do. The user panel
(`whole` scope) gets D2 and D3 only.

## Considered and rejected

- **Reuse the previous generation's `node_modules` by moving it.** pnpm's junctions hold absolute targets in the old
  generation (cache cleanup already relies on that), so a moved tree points back into the old generation and fails the
  link inspection; relinking means rewriting pnpm's layout. The old generation is also what running plugin services
  load until restart, and it is the state a failed rebuild leaves in place. Not sound.
- **Reuse it by copying.** 10.0–10.6 s for `node_modules/.pnpm` with Node's copy, against 4.1–4.8 s for pnpm's own
  offline install. Slower.
- **Block cloning (`package-import-method=clone-or-copy`).** Clones are single-link files, but Node's copy on Windows
  does not clone (libuv implements FICLONE on Linux and macOS only), and ordinary NTFS volumes cannot. No gain here.
- **Copy only changed source files into the snapshot.** The snapshot outside `node_modules` is 2.5 MiB / about 420
  files; `component copy` (1.7–2.3 s) is mostly its two fingerprint passes, which guard the copy. Under 0.5 s to gain.
- **Scan only the store files this install uses.** The damage scan (1.9–2.5 s) hashes the whole store. Checking
  instead the installed files against the store's per-package index would hash 117.5 MiB instead of about 160 MiB and
  read pnpm's index format. About −0.7 to −1.0 s; a separate change if wanted, because it replaces an integrity check.

## Risks / Trade-offs

- A plugin package or its dependency needs a package only an app brings in (a phantom dependency through hoisting) →
  it would fail to load. Mitigation: during implementation every bundled plugin service module of the real core is
  imported from a filtered generation (recorded here); the fixture tests (`component-scope.test.ts`) hold the filtered
  path and that plugin services still load; `XRB_REBUILD_SCOPE=whole` restores the full install.
- pnpm's `--filter` with `--frozen-lockfile` changes meaning in a later pnpm → the package manager is pinned
  (`pnpm@9.15.9`); a test keeps that a mismatching unselected importer is refused.
- The equivalence test (#156 D6) compares plugin folders without `node_modules`; it keeps passing unchanged. A fixture
  package with an external dependency is not added, because the fixture installs nothing from a registry.

## Open questions (decided)

- The damage scan stays as it is; narrowing it is a later change, because it would replace an integrity check.
- A first install (empty or renewed store) stays a full install; no `pnpm fetch` step.

## Implementation notes

- **Where the narrowing lives.** `embeddedSnapshotRunner().install(ctx, only)` takes package names (checked against
  the package-name pattern) and adds `--filter=<name>...` only to an offline install from a complete store that passed
  the damage scan. A failed narrowed install goes through the existing renewal: the store is removed and everything is
  installed online once; the job log says `The narrowed offline install failed (…)`. `runEmbeddedWorkspace` passes the
  component packages (plugin packages and their workspace dependencies) when `components` is set, which
  `setupEmbeddedServices` does in `units` scope only. The job log names them: `Installing only … and their dependencies.`
- **Tests.** `embedded-package-store.test.ts` (local tarball, no network): a narrowed install leaves the unnamed
  package without dependencies and installs the named one's; a damaged store and an incomplete store install
  everything; an app manifest that does not match the lock file fails the narrowed install and the one full retry
  (`ERR_PNPM_OUTDATED_LOCKFILE`); a failed narrowed install renews the store and installs everything.
  `component-scope.test.ts`: plugin services load from a narrowed generation without opening anything under
  `projects/`; `whole` scope installs everything also from a complete store; no second plan step, and the output check
  comes before the one input recheck; an edit right after planning fails the copy check and an edit during a package
  build fails the rebuild. `rebuild-components.test.ts` no longer expects a `component plan` duration line.
- **Real core.** `component-install-real.test.ts` copies the real core's `embedded/` and `packages/`, prepares
  components twice in `units` scope (the first install fills the store from the network) and checks on the narrowed
  generation: every declared dependency of the four installed plugin packages is installed inside the generation, no
  app has `node_modules`, and every declared plugin service module imports (debug, three of Hands, Azure, both WebXR
  publishers, the headset packager: 8 modules). It passed locally in 54 s; it runs in the public Node lane.
- **D2 and D3 in code.** `runEmbeddedWorkspace` takes `prepared: { plan, before }` and an `output` callback that runs
  after the package builds and before its one whole-fingerprint recheck; `setupEmbeddedServices` passes both and no
  longer recomputes the component inputs. The output is still fingerprinted twice, at the path readiness checks use.
- **Development guide.** `docs/development.md` describes the narrowed install and lists the new focused test.
- **Recipe guard.** The recipe files changed; the recipe stays 1 and the recorded hash is renewed with a note: the
  plugin folders and built output are unchanged (equivalence test), only app dependencies nobody reads are left out.

## Measured results

`XRB_REBUILD_SCOPE=units XRB_BENCH_ROOT=<empty folder> node packages/control-panel/test/fixtures/rebuild-bench.ts`, all
five cases, three runs per case, medians in seconds, before and after in one session (2026-12-09, same machine and
settings as above). Before is `225b8c14` (main), after is this change at `ab3fa302`; both checkouts unchanged by the run.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| **checks** | 0.0 → 0.0 | 3.6 → 3.7 | 3.1 → 2.6 | 3.4 → 3.1 | 2.0 → 1.4 |
| **application components** | 30.2 → 21.0 | — | 20.6 → **10.8** | — | — |
| component inputs | 1.5 → 1.4 | — | 1.7 → 1.4 | — | — |
| component plan | 1.5 → — | — | 2.0 → — | — | — |
| component copy | 2.0 → 1.9 | — | 2.1 → 1.9 | — | — |
| component install | 17.0 → 13.2 | — | 9.5 → **4.7** | — | — |
| component build (hand-tracking-input) | 2.3 → 1.8 | — | 1.8 → 1.8 | — | — |
| component output check | 5.0 → 1.3 | — | 2.9 → 0.4 | — | — |
| component input recheck | 0.9 → 0.6 | — | 0.5 → 0.4 | — | — |
| **host and plugins** | 278.3 → 236.5 | skipped | skipped | skipped | 58.1 → 51.0 |
| **total** | 299.0 → 257.1 | 3.6 → 3.7 | 24.1 → **13.3** | 3.4 → 3.1 | 60.1 → 52.4 |

What the numbers say:

- A plugin file change now costs 13.3 s instead of 24.1 s; application components 10.8 s instead of 20.6 s. The install
  (4.7 s, narrowed) halves, the plan step is gone, and the output check (0.4 s) walks 2,871 instead of 9,221 files and
  no longer recomputes the inputs. That is 9.8 s on components, more than the about 7.3 s the plan expected, mainly
  because the output check fell further (2.9 → 0.4 s) than estimated. The case's checks fell 3.1 → 2.6 s.
- Case 1 starts with an empty store and installs everything, as decided; it gains from D2 and D3 (plan step gone,
  output check 5.0 → 1.3 s). Its component install moved 17.0 → 13.2 s, which is within that case's spread (11.5–19.0 s
  before, 11.4–29.3 s after: the first install downloads).
- The readiness checks of cases 2 and 4 did not measurably change (3.6 → 3.7 s and 3.4 → 3.1 s, both within their
  run-to-run spread of up to 1.2 s); the 0.4 s the plan expected from walking a smaller generation is not visible.
- Host and plugins (cases 1 and 5) is untouched by this change; its differences are compile-time spread (one run of
  each case before was 15–40 s slower than the others).
- Single slow runs (case 3 run 3 before, 47.9 s for components; case 1 run 1 after) are outliers of the machine, not
  of the code: medians are reported.

## Review follow-ups

- **Workspace root.** `--filter=<name>...` does not select the root importer (`.`), so a root dependency (a shared tool a
  plugin build script calls) would be missing from a narrowed generation and fail the package build, past the install
  fallback. The narrowed install now adds `--include-workspace-root`: the embedded root declares no dependencies today,
  so the install stays as small; `embedded-package-store.test.ts` gives its fixture root a dependency and requires it in
  the narrowed generation. Recipe 1 keeps; its recorded hash is renewed with a note.
- **Spec wording.** The scenario "Store incomplete or damaged" became two: an incomplete store (no complete marker for
  the lock file) installs everything without renewing the store; a damaged store or a failed narrowed offline install
  renews it and installs everything online once. That is what the code did; only the wording was wrong.
- **Real-core test.** `component-install-real.test.ts` compares the declared service modules with the expected set of
  eight instead of requiring at least six.
- **Left for later.** A failed narrowed install renews the store even when pnpm refused the lock file
  (`ERR_PNPM_OUTDATED_LOCKFILE`), which is not store damage: a full download that then fails the same way. As before
  this change for any failed offline install.
