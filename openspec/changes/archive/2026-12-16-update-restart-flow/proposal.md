# Proposal

## Why

Update can successfully install new core code but show a red failure dialog solely because the workspace has unpublished commits. Separately, apps cannot expose free-form values such as a destination URL through their App settings.

## What Changes

- Treat a freshly checked, ahead-only Update checkout as successful without changing its local branch, index or files. Keep any note about unpublished commits in the job log only.
- When a successful Update needs activation, show a brief non-blocking status and restart in place if idle. During a live app session, show one notice with Restart now and Later, without stopping the app unless the person explicitly confirms.
- Continue eligible workspace plugin follow-up rather than deferring it because of unpublished commits. If safe follow-up must wait for activation, resume it after restart without repeating the source update or causing a restart loop.
- Keep the error dialog for genuine blockers, pairing each plain explanation with one safe recovery action without hiding partial success.
- Add a `text` App setting with optional maximum length and HTTP(S) URL validation. Commit it on blur or Enter and carry it through the same saved, launch, live and delivery paths as the existing types.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Update checkout classification, actionable blocker reporting and idle activation.
- `app-settings`: Text declarations, validation, editing and value transport.

## Impact

Control panel Git Update and follow-up, shared browser maintenance and restart flow, the runtime's App settings contract, focused tests and documentation. No branch publication, history rewrite, or changes to the person's panel are part of Update or its verification. The public core uses a neutral URL fixture; any real private app adoption belongs to its owning workspace repository.
