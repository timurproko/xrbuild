## Decisions

- Failure memory is derived from the jobs the page holds; retry is POST /api/background-rebuild/retry, which clears the keeper failure memory.
- Build already prepared inside its own job and Publish works against the loaded services, so only the UI lock and prompts were removed.
