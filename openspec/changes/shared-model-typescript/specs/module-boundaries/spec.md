# Module-boundaries spec delta

## ADDED Requirements

### Requirement: The shared model is pure, type-checked TypeScript

The shared model in `packages/control-panel/ui/shared/models/` SHALL be TypeScript that `pnpm check:types` checks, and the panel server and the browser UI SHALL both import it. A model file SHALL import only other model files and SHALL read no DOM, storage, network, process or node API; a model file that needs such a value receives it from its caller. The JavaScript files under `ui/` SHALL be listed in a ratchet test, and that list SHALL only shrink, so new UI code is TypeScript.

#### Scenario: A model file reads the page
- **WHEN** a file under `ui/shared/models/` reads `window`, `document`, `localStorage` or a DOM member such as `querySelectorAll`
- **THEN** the purity test fails naming the file and the API it reads

#### Scenario: A model file imports outside the model folder
- **WHEN** a file under `ui/shared/models/` imports a module outside that folder, or a node built-in
- **THEN** the purity test fails naming the file and the import

#### Scenario: New UI code in JavaScript
- **WHEN** a new `.js` file is added under `ui/`
- **THEN** the ratchet test fails until the file is TypeScript, and a converted file fails until it leaves the recorded list

#### Scenario: The server imports the shared model
- **WHEN** a server module under `src/` imports a file from `ui/shared/models/`
- **THEN** the import uses the `.ts` path and the module boundary test passes
