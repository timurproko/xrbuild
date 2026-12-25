## 1. Read-only schema store

- [x] 1.1 Remove the schema write routes, their store helpers, the lock and temp-file writer, and the usage counting from the panel.
- [x] 1.2 Remove the `controller-mappings-changed` event and its page listener.
- [x] 1.3 Rewrite the store tests around seeded files: reads never write, invalid stores stay untouched, and a served GET answers the store only.

## 2. Specs and docs

- [x] 2.1 Modify the `controller-mappings` requirement for the workspace store to the read-only behavior.
- [x] 2.2 Update `docs/controller-mappings.md` to describe the read-only store.
