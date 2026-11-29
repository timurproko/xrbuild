# Design

## Closure member

The resolve stage adds the committed post-processing selection: the layer's plugin, its prepared runtime generation and the supervisor. The runtime receipt's absolute source binding is replaced by a package-relative one in the staged tree.

## Host-side supervisor

Today the panel starts the supervisor and passes a runtime handle in the run configuration. In a package, the host reads the frozen selection from its config, starts the supervisor with package-relative paths, and passes the same handle to the app. Managed runs keep the panel-driven path.

## Redistribution

A layer whose runtime or models are not redistributable marks them in its payload manifest; targets that leave the author's control refuse them unless the author confirms (step 1 flag).

## Out of scope

Browser and published web builds, which stay skeleton-only.
