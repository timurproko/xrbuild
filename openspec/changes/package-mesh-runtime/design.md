# Design

## What exists

- `resolveMeshPackage` (control-panel `src/hand-mesh-package.ts`) resolves the preset's mesh layer, verifies its
  installed runtime receipt, reads the plugin's `xrb-mesh-payload.json` (payload v2: `from` runtime, plugin folder or
  pinned dependency; `include` patterns; `to`; `redistributable`), and writes `hand-mesh/mesh.json` with a SHA-256 per
  file, the launch program, arguments and settings.
- The native host (`native/host/src/packaged_mesh.cpp`) verifies `mesh.json`, refuses any unlisted file under
  `hand-mesh/`, and starts the program through the same mesh supervisor and protocol the panel uses.
- Limits already fit: a payload may hold up to 32,768 files; the SOMA CPU runtime has 22,604 files (about 1.2 GB).

## Gaps found

1. No mesh plugin declares `xrb-mesh-payload.json`; packaging now fails with a one-line reason.
2. `portableFile` (control-panel `src/package-content.ts`) refuses about 12,600 runtime files: C/C++ headers, `.lib`,
   `.cpp`, `.c`, `.bat`, and folders named `tests`, `test`, `src`, `config`, `build`, `third_party` or dot-folders.
   Warp compiles CPU kernels at run time from its bundled headers, so dropping headers breaks the mesh.
3. The runtime `boot.py` reads `.xrb-hand-mesh-runtime.json` for the absolute plugin source path; packages carry no
   receipt and no plugin folder.
4. Spec conflict: hand-postprocessing "Mesh selection per hand preset" says packages stay skeleton-only, while
   "Excluded contexts remain skeleton-only" says packages include the runtime.

## Decisions

- **Ship everything (CPU runtime) in the package.** Offline, reproducible and verified at build time; no installer,
  consent or network on the device. The cost is package size. Download-on-device was considered and rejected for
  stations.
- **Scoped gate exception.** Only files resolved from `from: "runtime"` entries of a verified mesh runtime skip the
  name-pattern part of `portableFile` (source, header, test, build and config names). They keep relative contained
  paths, Windows reserved names, credential, secret and key names, uniqueness, the content leak gate (author paths and
  markers) and the redistributable flag. Plugin-folder and dependency entries keep the full gate.
- **Package boot.** The plugin ships a package boot placed at the package's `boot.py` (the runtime's own `boot.py` is
  not included), which runs the service code shipped next to it under a folder name the gates allow (not `source` or
  `src`).
- **CPU only.** Packages use the CPU generation even if the author installed the GPU overlay.
- **No writes into `hand-mesh/`.** `-B` already prevents bytecode; caches such as warp kernels must resolve to the
  user's cache folder. A packaged run confirms it.

## Risks

- Content leak scanning of 1.1 GB of site-packages may be slow or flag compiled paths from upstream build machines;
  the first run records findings, and any reviewed exception is scoped to verified mesh runtime files.
- A station cannot be exercised here; Desktop shares the package format and is the verification target.
