## Context

Finalized reports are published with a manifest. Check logs, observations and captures can live beside the private run journal in a different folder. A share must follow the run's identity, not a path supplied by the page.

## Decisions

- Show one ZIP in front of the individual sharing rows. Generate it on demand from the finalized report and saved artifact IDs, including earlier check logs. Use the existing ZIP writer and atomically replace the completed archive inside the run folder, so deleting the run removes the ZIP as well.
- Write new check logs without private PC details. For existing artifacts, derive share copies without changing the saved originals: filter legacy logs and notes, and export only the documented numeric timeline schema. Do not copy raw process transcripts, raw camera recordings or internal journal files.
- Keep the authorized paired-reader reference in the shared report. Its local manifest and byte identity remain unchanged for older runs.
- Resolve Copy file, Download and Explorer actions to a saved run and artifact only. The Windows panel sets a file-drop clipboard item for local requests. A refusal offers the download without showing clipboard success. The report box still copies text.

## Scope

Checklist layout, selected-case reveal, answer presentation and running-dialog copy do not affect the share and are outside this change.
