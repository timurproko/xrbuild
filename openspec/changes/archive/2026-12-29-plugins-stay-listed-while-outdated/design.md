# Design

## Context

The panel loaded plugin services only from a copy that was current with the sources, so a source edit or an unfinished rebuild emptied the Plugins list.

## Decisions

- The readiness read names the last complete generation of a failed or building receipt, and verifies its files before use.
- Listing and loading read declarations and code from that one verified generation, with live preferences and native identity kept.
- A complete replacement swaps in at once; healthy services stay listed when one fails to load.
- Build, Publish and Run keep the strict readiness check and wait for a rebuild.
- A newer panel restarts only when its replacement is ready and nothing runs; a missing copy starts one rebuild when the receipt is the product's own.
