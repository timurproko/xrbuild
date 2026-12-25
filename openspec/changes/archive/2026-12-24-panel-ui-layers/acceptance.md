# Conditional implementation acceptance

Verdict: accepted only when an authorized human directly merges the containing exact pull-request head after required current-head validation, explicitly asks the active agent to execute that protected exact-head merge while it is currently eligible, or, only when delivery policy permits it and repository auto-merge is enabled, personally enables native auto-merge for the unchanged head and GitHub integrates it after validation succeeds. The native auto-merge route does not apply to pull requests changing `.delivery/repo.json` or the repository skill catalog.

The maintainer integration decision accepts these scenarios:
- The panel's Apps, Settings, Plugins, Hands and console pages load and behave as before from the new folders.
- A file in a lower layer that imports a higher layer fails the layer test.
- The Plugins page and the plugin settings form get their view rules from feature modules.
- The Hands editors read and write through their own stores (the adjustments and layer stores).
