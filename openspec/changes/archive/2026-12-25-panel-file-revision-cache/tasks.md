# Tasks

## 1. Revision-cached panel files

- [x] 1.1 Serve panel files under `/rev/<revision>/` with immutable caching and rewrite documents to name that path.
- [x] 1.2 Test that an edited file is served under a new revision, an unchanged one keeps its path, an old revision never answers and documents and `/api` stay `no-store`.
