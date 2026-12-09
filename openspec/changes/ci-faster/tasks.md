## 1. control-panel tests run in four parallel shard jobs

- [ ] 1.1 Add the `control-panel` matrix job (shards 1-4, `fail-fast: false`, same gate, setup and env as Node tests) and drop control-panel from Node tests' recursive run.
- [ ] 1.2 Require the `control-panel` result in `CI required` with the `node` selection, with policy tests for failed, cancelled, skipped and missing shard results and for the shard command.

## 2. The embedded suite runs once per pull request

- [ ] 2.1 Remove `pnpm test:embedded` from Node tests and widen the `embedded` selector to every path that selects Node tests, with a policy test that the selector is a superset.

## 3. update-publication runs as three files

- [ ] 3.1 Move the case body into a helper and register it from one test file per layout, with the 66 cases unchanged.
