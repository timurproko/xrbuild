## Context

The existing console owns real measurement and comparison logic. Refactoring it avoids a mock flow or a second set of checks. The existing overlay remains available.

## Decisions

- Freeze the chosen check, part, platform and project at Play. Prepare standalone parts; a whole comparison retains its canonical sequence, recording and run-scoped settings.
- Keep work in an identified session. Validate ownership before stopping, preserve prior settings, and retire failed attempts before offering relaunch. Admission, manual entry and a new immersive frame are different facts.
- Use the existing sidebar, platform selector, half-width field, setup rows, tabs and dialog. Show instructions and observation buttons in the dialog while recording events separately. History expands actual files; the Logs drawer contains events only.
- Store local captures separately from bounded, atomically published sanitized summaries. A reference identifies one source, run and artifact; resolution requires existing authorized file access. Latest-run retrieval filters by build and baseline.

## Risks

Missing optical observations and missing runtime measurements are not passes. Equipment-specific proof requires the target devices; a browser exercise cannot establish it.
