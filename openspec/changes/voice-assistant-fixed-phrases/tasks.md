# Tasks

## 1. Fixed phrases

- [x] 1.1 Read common commands in five languages by rules before the model and fall back to the model for anything not fully understood; tests cover running without the model, the fallback and no wrong answers over the replay and unseen phrases.
- [x] 1.2 Show which sentences the rules understood in the developer view and allow a replay with the rules off.

## 2. Model runtime

- [x] 2.1 Fetch the model runtime when the model loads and refuse a file whose SHA-256 differs from the pinned release; tests cover a matching file, a changed file and a missing file.
