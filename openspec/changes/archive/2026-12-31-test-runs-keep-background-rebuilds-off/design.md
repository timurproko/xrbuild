# Design

## Context

Background rebuilds are off by default only in a managed test run, which sets `XRB_TEST_RUN` and `XRB_TEST_ROOT`. A plain `node --test` run has neither, so it reads the person's saved setting from their real home and can start a background components rebuild inside a test.

## Decisions

- Treat any node:test process as a test run. node:test sets `NODE_TEST_CONTEXT` in each test file's process and in the processes it starts, so both managed and plain runs are covered without a per-file override.
- A plain run ignores the saved setting, because that file is the person's own and not the fixture's. A managed run keeps reading its own saved setting from its run root.
- The environment value still decides first, so a test about background rebuilds turns them on itself.

## Risks / Trade-offs

- A test file run directly with `node` (outside `node --test`) gets no `NODE_TEST_CONTEXT`, so it keeps the old default. Such files are not part of the documented checks.
