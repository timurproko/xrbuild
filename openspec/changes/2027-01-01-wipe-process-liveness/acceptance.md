# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- `pnpm panel:dev:clean` removes an idle test run whose recorded process has exited, even when Windows refuses to open its process id.
- The wipe and the scratch sweep keep a test run whose recorded process still runs.
- The hand transport, hand provider worker and hand acquisition CI steps keep their scratch under the runner temp folder.
