# Tasks

## 1. Portable Run intent and typed plugin admission

- [ ] 1.1 Add the shared platform-scoped payload codec. In `portable-run-values.test.ts`, cover a valid payload for each platform; positive Perspective polarity; explicit false, empty inputs and empty Debug sets; input/set normalization; sparse Render Inherit versus explicit Auto/Off/100%; cursor enum and scale bounds; named Hands/Debug ID shape, including missing-but-well-formed IDs and rejected sentinels. Table-test all excluded field classes, raw monitor indexes/serials, bad enums and types, unknown/nested/prototype keys, native settings on Headset, and controller/ray settings incompatible with explicitly selected inputs. Deep-freeze inputs and prove parsing returns detached, normalized intent without availability facts or IO.
- [ ] 1.2 Add bounded passive plugin declaration/record checks. In `portable-run-plugins.test.ts`, cover booleans, enum tokens and numeric range/integer boundaries; caller-supplied owner versus a spoofed record; exact semantic version and platform matches; duplicate declaration conflicts and duplicate blocks; unknown owner, version mismatch, bad field/type, unsafe keys/values and all count/byte caps. Demonstrate that safe missing-owner data stays readable and only becomes admitted after the returning exact schema validates it. Keep registry and pure tests independent of real plugins and local bindings.

## 2. Revisioned workspace preset library

- [ ] 2.1 Add the common bounded file reader/writer and the initially empty Browser, Desktop and Headset library. In `portable-run-store.test.ts`, show a missing library read creates neither file nor directory, even when old records exist (use an unrelated sentinel and a deliberately malformed legacy file, rather than adding a legacy-shape fixture). Cover detached snapshots, adding the same name on two platforms, same-list name collision, stable IDs on overwrite and rename, reorder as exact permutation, removal of the last entry, wrong-platform mutation, and other lists left unchanged.
- [ ] 2.2 In `portable-run-store.test.ts`, cover missing revision and stale byte/revision refusal, two concurrent writers with the same revision, an external byte change, A-to-B-to-A edits not reviving the old revision, and malformed, unsupported, oversized, hard-linked or path-escaped input refused with bytes preserved. Inject a deterministic failure immediately before the final replacement and assert the committed bytes and owned temp/lock cleanup; test an existing lock is never stolen. A read during a blocked pre-replace write sees the old snapshot, then the new one after success. Remove the owner from a test registry and show that rename/reorder and editing another record preserve an opaque block, new or modified opaque blocks fail and reinstalling the exact schema revalidates it.

## 3. Independent app working copies

- [ ] 3.1 Add revisioned app working-copy reads and writes by trusted project and platform using the common codec and persistence path. Extend `portable-run-store.test.ts` with no-file missing reads; independent workspace apps (including same visible name across identities), platforms and selected projects roots; stable bundled identity before/after preparation without creating a product copy; detached values; clear only one entry; syntax-only prior preset hint survives deleting the named record; malformed/unsupported/oversized app state and stale writes; unavailable plugin round trip through unrelated edits, with new/changed opaque values refused. Confirm the library, manifests, prior settings, local bindings and unrelated workspace data stay byte-identical where the edit does not own them.
- [ ] 3.2 Check the documented read/admission and edit seams against their final signatures. Confirm from the changed-file list and call sites that no existing route, UI, resolver or operation reads or writes the new files. No device, browser, native host or full suite is needed.

## Focused commands (after implementation)

Run from the task checkout root in Git Bash. Use short fixture names and `temporaryDirectory(t, {prefix})` from `@xr-build/test-runner/temp`. The explicit `.artifacts/s` parent keeps disposable files inside this checkout; `--path-tail=160` is for these small fixtures, not the public build fixtures. Do not start a panel or use private data.

```bash
# Outcome 1
XRB_TEST_ROOT="$(node -p "require('node:path').resolve('.artifacts/s')")" pnpm test:focus --path-tail=160 -- packages/control-panel/test/portable-run-values.test.ts packages/control-panel/test/portable-run-plugins.test.ts
# Outcomes 2 and 3
XRB_TEST_ROOT="$(node -p "require('node:path').resolve('.artifacts/s')")" pnpm test:focus --path-tail=160 -- packages/control-panel/test/portable-run-store.test.ts
# Spec preflight
delivery openspec validate run-preset-store --type change --strict --no-interactive
```
