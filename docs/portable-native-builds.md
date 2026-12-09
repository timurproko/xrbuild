# Portable native build paths

Managed host rebuilds use `XRB_PORTABLE_PATHS=ON` and the shared policy in
`native/cmake/PortableArtifacts.cmake`. This is a build-path policy, not the later neutral
product-identity migration: executable names, host UI/log text and provider ABI remain unchanged.
Explicit source-local host builds keep their development configuration.

The policy requires MSVC 19.29 or newer and checks that the compiler actually maps `__FILE__`
in a generated compilation, with unknown-option warnings treated as errors. It applies deterministic
prefix mapping to the host and linked browser wrapper. The separately compiled packaged
`mesh-supervisor` always uses it; the authoring `xrb-mesh-supervisor` retains its existing behavior.
The native package allowlist currently ships no provider-session helper or provider-common library.
Any newly admitted core-native target must use the same policy and built-byte verification.

Mappings are separate `/pathmap` switches, **not comma-separated values**. Their ordered roots are
build output → `runtime-build`, dependencies → `runtime-deps`, core source → `runtime-src`.
Nested dependency/generated files are mapped before the enclosing source root. Paths with spaces
are supported. Linkers embed only the artifact's PDB basename, never a build-machine symbol path.
Keep PDB/map files outside packages; configure debugger source lookup against the relative mapped
roots when investigating a crash. Assertions and required legal/resource content are not removed.
No post-build byte replacement or author-built-binary exception is allowed.

## Cache migration

Managed rebuilds use receipt version 2 with `portablePolicy: 2` and a fresh `b-p2` compiler
tree. The earlier `b` folder and immutable runtime generations are retained, not repaired or
silently removed. A complete legacy receipt, missing/older policy, changed source, changed native
dependency pins or changed shared CMake policy requires **Rebuild** before reuse. Confirmation of
an outdated package cannot override this admission check. Read-only discovery creates no files and
starts no compiler; invalid managed state never falls back to the source-local host. Failed or
cancelled rebuilds remain inactive, preserving previous packages and already-running generations.

The source fingerprint hashes actual source bytes, including all files under `native/cmake/`;
changing an included policy is a build input even if timestamps appear newer or are restored.
The receipt retains the existing whole-runtime metadata fingerprint and additionally binds
`portableOutput`, a SHA-256 identity of selected package files and their per-file SHA-256 hashes.
Unlike inode/mtime metadata, this identity survives copying and detects same-size replacement.
The receipt is author-side cache metadata, never portable package content.

## Publication checks

Before activation, `packages/control-panel/src/portable-native.ts` scans the copied immutable
runtime, not just its build directory. It checks every selected native artifact for absolute paths
and full real home/core/workspace/dependency/build roots, with streaming encoded/UTF-16 support.
The only supplier compatibility is the existing delivery gate's exact pinned browser-runtime
hashes; neither the authored host nor supervisor has a path exception. Actual author roots block
supplier files too. Vendor-review trailing-name fingerprints are not used as producer identity:
the checkout basename can also be the deliberately retained development branding. Supplier-review
protection at the delivery gate is unchanged.

The rules live in `portable-scan.ts` and `portable-scan-worker.ts`: the same 1 MiB windows with
their overlap are searched on the calling thread for files up to 4 MiB and on worker threads for
larger ones, with the same verdict. A complete receipt also records `portableCheck`, the key of
the verifier version (`PORTABLE_VERIFIER`), the roots and the reviewed supplier hashes. A new
runtime's file whose path and SHA-256 equal a file of the previous runtime, re-hashed and matching
its receipt, under an equal key, is not searched again; every file is still re-hashed. Raise
`PORTABLE_VERIFIER` when a verdict could change; `portable-verifier.test.ts` fails until the rule
files' hash is recorded. A runtime is kept unchanged only when its receipt carries the current key.

Input/output changes during copying, verification, cancellation or receipt publication cannot
activate a partial generation. SHA-256 of copied bytes must match the source inventory and the
verified inventory written to the receipt; normal delivery scanning and archive reconciliation
still run independently. Development/test executables not admitted to the package are not silently
made distributable by scanning the host closure.

## Focused Windows checks

Configure a clean build directory with the usual dependency/root arguments plus
`-DXRB_PORTABLE_PATHS=ON`, then build Release. Run its `host-tests.exe` and
`packaged-mesh-tests.exe <external-scratch-directory>`.

`node --test packages/control-panel/test/portable-native.test.ts` compiles a small real policy
probe on Windows, checking nested dependency/generated files, spaces and development opt-out.
Set `XRB_TEST_PORTABLE_HOST_RUNTIME` to the freshly built Release folder to additionally run the
unchanged content gate on the actual host, browser runtime and packaged supervisor. Set
`XRB_TEST_PORTABLE_ROOTS` to a JSON array of actual build/dependency/workspace root paths for an
independent streaming scan of every native package member. `XRB_TEST_ROOT` selects disposable
output. No inert PE fixture is a substitute for this lane.

`portable-desktop.fixture.ts` builds and reconciles a real ZIP, extracts it under a spaces/non-ASCII
path, hides its test-owned author app/runtime inputs and removes ambient development tools from
PATH. A Windows write-deny ACL (data/append/attribute rights, not the shared synchronization right)
is enforced and tested before launch. The host must render a captured page, exit normally, leave
all installed membership/hashes unchanged and drain every CEF child. Only test-owned ACLs and
inputs are restored during cleanup; no shared checkout/runtime is renamed or denied.

The native CI package fixture also runs these checks using its freshly rebuilt managed runtime,
then scans every native Hand package artifact including its public provider and fixture worker.
Ordinary Node CI without that runtime explicitly skips the real-host check. Use the existing manual
CI dispatch on the exact branch/head to obtain native coverage before relying on it; draft automatic
checks do not build the host.

## Remaining boundaries

Path-free output does not make branded bytes neutral. A separate delivery must compile genuinely
neutral host/provider/ABI/config resources and supply a built-app/default offline native Desktop
source-export launcher. Published-content mesh and optional first-run prerequisites have separate
contracts. A public Desktop/supervisor fixture proves neither calibrated device acquisition nor a
private target's installed behavior.
