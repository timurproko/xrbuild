## Context

Build offers one shared Embedded checkbox wherever the selected package platform supports both content modes. Run already uses the design-system pill Select for the Headset connection. Headset package content is stored in the project's package-platform settings separately from the Run connection.

## Goals / Non-Goals

- Keep the pill opposite the Build platform buttons, and show Embedded (first/default) and Published (second).
- Keep the existing checked/unchecked meanings, save ordering, and publication notice. Leave other controls and package artifacts unchanged.
- Do not add a package mode, migration, device requirement, or live publication check.

## Decisions

- On Build for Headset only, render the existing pill Select with the same sizing variant as Cable. Leave Station, Desktop and Run as they are; a fixed published-only target still needs no choice.
- Map Embedded to the existing true path and Published to the existing false path. Continue to show the selected value while saving, and prevent it from being changed twice during the same save.
- Extend the existing Headset portion of the package browser journey for order, default, mode switching and persistence. Update affected callers without broadening their intent. Use disposable projects and the existing publication guard; no device, signing, or real publication is needed.

## Risks / Trade-offs

Choosing a mode takes an extra click, but neither label is implicit. The dropdown uses the shared keyboard and pointer behavior rather than adding a second implementation. Handling both choices in the existing save path avoids a schema or packager change.
