# Proposal

## Why

Build can reject compressed image bytes as an author path, and slow plugin discovery can blank the panel even when Build succeeds. The reviewed live fixes also simplify maintenance, correct drawer scrolling, and make the fullscreen Debug close control usable without accidental exits.

## What Changes

- Distinguish ambiguous binary UNC share-only tokens from real author paths, without an asset-type exception or changes to exact supplier review evidence.
- Show a single maintenance action in Restart, Rebuild, Update order and give the open drawer and workspace independent scrollports without changing audited prerequisite resources.
- Keep the panel rendered during discovery while preserving the freshness gate for actions.
- Scale the mouse-only fullscreen close X with physical output height, then ask for confirmation in a raised 3D Kit dialog that preserves the world and blocks app interaction.
- Integrate the live changes on top of the portable Run storage, delivery cutover, and unified Run settings and preset menu, without modifying the live checkout.
- Move Update failures to the shared error dialog with a short summary, complete copyable diagnostics, and Retry and Close actions. Document and demonstrate the template in the design gallery.

## Capabilities

### Modified Capabilities

- `build-pipeline`: Author-path scanning distinguishes compressed binary data from actual UNC strings.
- `control-panel`: Single-action maintenance, independent drawer scrolling, non-blocking discovery, and the optional fullscreen close flow.

## Impact

Control panel scanner, server, UI and tests; runtime screen-plane drawing, cursor, Kit dialog, input ownership and app UI scoping. No native-host, app-source, managed runtime, or audit-pin edits are expected from this change.
