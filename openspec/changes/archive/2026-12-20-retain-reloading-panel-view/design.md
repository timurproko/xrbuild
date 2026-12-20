## Context

The existing restart flow waits for the replacement process, but not for the replacement document to draw its view. Both the changed-revision restart and the idle development swap currently use a normal same-URL replacement. The new page deliberately suppresses its Loading card during the handoff, which leaves an empty workspace while startup reads are pending.

## Goals / Non-Goals

- Preserve the visible page and its existing Reloading status while a replacement document becomes ready.
- Leave unchanged-document warm resumes, service ownership, restart confirmation and failure recovery alone.
- Do not persist a visual copy, introduce new history entries, or intercept reload commands owned by the browser.

## Decisions

- Reuse the same browser-document handoff for restart and development reload. On a browser that supports same-origin navigation view transitions, hold the outgoing frame without an animation. Clear it after the existing page readiness gate reveals the replacement and restores the saved view. The outgoing frame is visual only, not a second interactive page.
- Treat a skipped transition or a replacement that takes longer than the existing reload allowance as a fallback to visible loading feedback. Keep recovery bounded so a stuck view cannot permanently cover a new page. Do not retain serialized markup or form values as part of the visual hold.
- Keep browser regression coverage on the real Apps route with an existing public project and a real startup response held at the browser boundary. Observe the outgoing frame while the replacement data is pending; release the response and observe the newly usable Apps view. Exercise the unchanged revision and the unsupported/skipped transition without a blank wait.

## Risks / Trade-offs

- The browser can skip a frame transition, including when its cross-document feature is unavailable. In those cases users see a quiet loading state, not the outgoing frame.
- A held frame is not interactive during navigation. There must be no delay after the existing readiness gate and no effect on ordinary links or same-document resumes.
