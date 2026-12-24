# Design

## Layers

Rank, lowest first: `shared` 0, `design-system` 1, `services` 2, `state` 3, `features` 4, `pages` 5, `gallery` 6. A file may import its own layer or a lower one. `test/ui-layers.test.ts` reads every import under `ui/` and fails naming the file and both layers; it also fails on a synthetic file that imports upward.

## Moves keep their public names

The server imports a few pure modules and serves the rest by path, so the server's static routes, the import map and the allowlists of served design-system files follow the moves. SDK module names (`/sdk/*`) are runtime names and are not paths under `ui/`. There is no build step.

## Splitting a controller

Each split controller keeps its old file as the entry: it holds the module state other files read, `init()`, and explicit re-exports of the moved functions. A `let` that another module assigned becomes an accessor or a held and released request, so a moved function never assigns another module's binding.

## Views take models

Views read models from `state/` and feature hooks (`useStoreSelector`, `useRowMark`), so a row redraws when its own mark changes, not on every drag.

## Hands editors

The editors publish their models and callbacks through their own stores (the adjustments and layer stores). A controller no longer queries the rendered controls, and the tab strip and `#hands-setup` carry their ids and roles from React.

## Browser tests and the resource timing buffer

The panel now loads more small modules than Chrome's default 250 resource timing entries. The shared browser fixture raises the buffer, so a test that reads a request's timing sees every request.
