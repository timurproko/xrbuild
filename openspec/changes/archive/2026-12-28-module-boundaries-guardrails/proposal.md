## Why

The panel server (`packages/control-panel/src`) is one 5,789-line composition root with flat helpers and no rule on
which file may import which. Before its files move into feature modules, two guardrails must exist and pass on main:
the panel server's layers import only downward, and core source files stay under a size budget.

## What Changes

- Add `packages/control-panel/test/server-layers.test.ts`, which fails when a server file imports a higher layer, a
  feature imports another feature other than through its `contracts.ts`, or `src` reads `ui/` outside
  `ui/shared/models`. The test lists today's exceptions as an allowance that only shrinks.
- Add `tools/module-boundaries/file-size.test.mjs`, which fails when a core source file over 800 lines is unlisted, a
  listed file passes its ceiling, or a listed file drops to 800 lines or fewer. Each listed file has a ceiling and a
  reason.
- Add the two `module-boundaries` requirements that these tests enforce.

Nothing the product does changes; no product code moves.
