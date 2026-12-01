# Design

## Context

See proposal.md for motivation. Startup already loads the shared design system but duplicates log styling. Host-rebuild has a Cancel API and button, but the shared is-building rule hides all buttons. Update uses separate Git and fresh-recipe runners that do not receive the job's abort signal. Protected-data checkout already has an immutable recovery journal.

## Goals / Non-Goals

**Goals:** Stop owned work, not just polling; preserve local state and explicit recovery; keep cancellation pending until children and cleanup have finished.

**Non-Goals:** Cancel desktop prerequisite installation, stop unrelated native hosts, discard updates already committed to disk, or automatically reset/stash a checkout.

## Decisions

- Reuse shared copy markup, clipboard helper and progress log styles. Explicitly allowlist the clipboard helper in the dependency-free bootstrap. The conflict footer drops the optional hint rather than squeezing the two actions.
- Store confirmed switching in bootstrap session state, so the continuation hint stays hidden across page reloads as well as immediately after the click.
- Extend the existing cancellation contract to Update. Thread an optional abort signal through job contexts, Git commands and fresh build/readiness recipes. Propagate cancellation rather than converting it into an ordinary repository failure or continuing independent follow-up work.
- Use process groups on non-Windows and owned taskkill trees on Windows. Cooperative fresh Node workers receive cancellation over IPC, stop their current command and finish receipt/lock cleanup before exiting; a bounded forced fallback prevents an unresponsive worker blocking forever.
- Use the existing immutable checkout transaction for cancellable fast-forwards, even without protected user-data differences. A stopped partial checkout keeps its journal and original index, never applies a reset or deletes an unknown lock. Retry resumes only recorded source changes and preserves outside edits.
- Use a distinct cancelled terminal job state and keep the cancelled flag for existing UI readers. Job waiting/cleanup, SSE completion, filters and cards recognize cancellation separately from failure. The modal closes after that result arrives; request errors stay visible and retryable. Cancelled Update never triggers automatic restart.
- Show a disabled Cancel immediately, before the prerequisite request. Reserve a single maintenance operation per panel origin across preflight, admission and following: without that reservation, repeated invocations can leave a second slow preflight that reopens the placeholder or starts another job after the first was cancelled. Cancellation freezes the existing header and leaves the button labelled Cancel while owned cleanup drains.

## Risks / Trade-offs

- Interrupting checkout may leave an incomplete source transition → retain the immutable recovery journal and report Retry Update before using that checkout; never silently discard edits.
- Forced worker fallback may prevent worker cleanup → preserve failed/building receipts and locks rather than claiming successful output or deleting unknown ownership; document recovery.
- A cancelled update may already have advanced a repository → retain update markers and explain that cancellation does not roll back completed source changes.
- Shared styling can affect other dialogs → scope log-border and running Cancel exceptions to maintenance progress components and exercise browser layouts.
