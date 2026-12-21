## 1. Adaptive page pacing

- [ ] 1.1 Feed current page cadence and per-provider timing and state to the governor.
- [ ] 1.2 Compare lower limits and recovery probes with their baselines, restore ineffective cuts and back off failed retries.
- [ ] 1.3 Update the native policy tests and document the new pacing behavior.

## 2. Live desktop override

- [ ] 2.1 Apply run-scoped changes in the host, report the applied limit and clear timing history without restarting providers.
- [ ] 2.2 Route the desktop switch to the current run only, retain idle persistence and handle failure and Stop.
- [ ] 2.3 Cover the command, panel and saved-setting boundaries in tests and document the live comparison.
