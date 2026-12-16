# Tasks

## 1. Update succeeds for ahead-only workspaces and restarts safely

- [ ] 1.1 Return success for a freshly fetched ahead-only checkout, preserve its branch, index and files, and keep any ahead note in the log. Add focused Git tests for success, workspace build eligibility, and unchanged divergence refusal.
- [ ] 1.2 Present distinct, plain recovery guidance for divergence, a conflicting local source edit, and fetch failure. Cover these and partial success in the result and UI tests.
- [ ] 1.3 Reuse idle restart admission for the successful Update handoff. Exercise automatic restart on a disposable panel, one Restart now/Later notice during a live session, deferred restart on Stop, and explicit confirmed restart without bypassing maintenance guards.
- [ ] 1.4 Continue eligible workspace plugin follow-up, including safe activation-dependent work after restart, without repeating checkout or restarting twice. Cover completion or deferral in focused tests and update the README and recovery docs.

## 2. Text App settings save and reach the managed app live

- [ ] 2.1 Add shared string, length, URL and effective-payload validation with declaration, saved value, launch codec and document stamp tests. Preserve old types and escaping.
- [ ] 2.2 Render a labelled text input in App settings and commit on blur or Enter without duplicate writes. Cover keyboard behavior, validation, read-only rendering and save/reopen in browser tests.
- [ ] 2.3 Carry the exact string from saved launch to a run-scoped live override; use a neutral URL consumer to prove that a subscription updates app content and Stop restores the saved value. Document declaration fields, bounds and delivery behavior in the App settings guide.

## Workflow follow-up

- Wire the first real consumer in an authorized checkout of the private app's owning repository, using the text default at startup and regenerating the QR on subscription updates. Keep the public core proof neutral.
