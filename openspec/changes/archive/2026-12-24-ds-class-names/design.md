# Design

## Context

The packaged prerequisite dialog ships the panel's shared stylesheets and view script. Those resources used the `xrb-` prefix for design-system class names, custom properties and data attributes. The package check exempted these resources from the build-tool marker rule, so the prefix was allowed to remain. Removing the exemption requires the resources to carry no marker names at all.

## Goals / Non-Goals

Goals: prerequisite resources carry zero marker occurrences, their audit pins are re-recorded from the real build, and the package check applies the marker rule to them without an exemption.

Non-goals: renaming file names, launch and runtime protocol names, native binaries, the app icon and card contract, or user-visible text.

## Decisions

- Design-system names move from `xrb-` to `ds-`: class names, `--xrb-` custom properties, `data-xrb-` attributes, `dataset.xrbX` reads and the `x-xrb-` panel request headers. Panel UI, tests and embedded plugin UIs change together so the shared names stay in step.
- Protocol and runtime names keep their existing values: query parameters such as `xrb-reload`, the native fixture output `xrb-fixture-`, dotted storage keys such as `xrb.hands.*`, and on-disk folder names. Changing them would alter behavior outside the prerequisite dialog.
- The controller art (`ui/controller-art.js` and `ui/controller-reference-derived.svg`) is pinned by exact bytes as owner-approved. Renaming its class names changes those bytes, so the owner re-approved the renamed art and the pins in `docs/confidentiality.md` and `controller-reference.test.ts` were re-recorded.
- The prerequisite resource audit (`src/prerequisite-resources.ts`) re-records each resource's hash, marker count and marker-list hash. The recorded marker count is zero for every audited resource.
- `src/delivery-gates.ts` no longer skips the marker rule for prerequisite resources. A resource that carries a marker is refused at its own path as well as in copies.
- The canonical `openspec/specs/control-panel/spec.md` stays at its baseline. The rename is expressed as MODIFIED requirements in this change's spec delta, so the delivery spec-divergence check passes.

## Risks / Trade-offs

- A panel process started before this change keeps answering with the old identity until it restarts. This is a one-time transition risk for running panels.
- Any out-of-tree plugin that styles against `xrb-` class names stops matching. The embedded plugin UIs in this repository are updated together.
- A future change that edits a prerequisite resource must re-record its audit pin in the same change; the audit test fails until it does.
