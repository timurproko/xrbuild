# Package the hand mesh runtime with Desktop and Station apps

## Why

Apps whose Hands preset draws a mesh cannot be packaged for Desktop or Station today. The mesh plugins declare no
package files, the package gates refuse much of a Python mesh runtime, and the plugins' runtime boot finds its code
through a receipt that only exists on the author's machine. Stations must run offline with exactly what was tested,
so the mesh runtime should ship inside the package rather than be downloaded on each device.

## What changes

- Packages of an app whose preset selects a mesh layer include that layer's verified CPU runtime, its service code,
  a package boot and its third-party notices, and run the mesh on a machine without the author's workspace.
- The package path gate admits files that come from a verified mesh runtime even when their names look like sources,
  headers, libraries or tests, because the runtime needs them; secret, credential, author-path and marker checks still
  apply to them, and every other payload keeps the full gate.
- The GPU runtime is not packaged; a packaged mesh uses the CPU generation.
- The SOMA and MANO plugins (private workspace, companion pull request) declare `xrb-mesh-payload.json` and a package
  boot that finds its service code next to it.
- The two hand post-processing requirements that disagree about packaged meshes are reconciled.

## Impact

Core: package content gates, mesh package resolution and their tests; specs build-pipeline and hand-postprocessing.
Private workspace: SOMA and MANO mesh plugins. Mesh-enabled packages grow by about 1.2 GB; packages without a mesh
preset are unchanged. Apps and the runtime protocol are unchanged.
