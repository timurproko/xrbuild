# Tasks

## 1. Shared model in TypeScript

- [x] 1.1 Convert the uncontested model files to `.ts` in place, move the four relocated helpers as described in the proposal, and remove their `.d.ts` files.
- [x] 1.2 Point every importer in `ui/`, `src/`, `test/` and `native/` at the `.ts` files, including absolute served paths.
- [x] 1.3 Add the purity test for the model folder and the ratchet test for JavaScript under `ui/`, and confirm each fails on a broken input.
