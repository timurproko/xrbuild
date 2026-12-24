## 1. Page reads during a job answer from the loaded plugin services

- [x] 1.1 Return at once from `Panel.readPluginServices` while a job runs, flagged as answered during a check, for every gated read.
- [x] 1.2 Answer extension reads during a job from the extensions already loaded, without reconciling their declarations.
- [x] 1.3 Test that during a job the extension list, an extension's state, its browser file and a gated API read answer while a check and the extension reconcile are held, and that with no job an extension read waits for the check.
- [x] 1.4 Describe which reads wait for the check, and when, in `docs/development.md`.
