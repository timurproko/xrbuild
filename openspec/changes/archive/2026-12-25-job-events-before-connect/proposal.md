## Why

A panel page reads its jobs with `/api/jobs` and opens its event stream afterwards: the Apps page about a second later, after its first reads, and a dropped stream reconnects later still. The panel sends `job` and `job-line` events only to pages already connected, so a line, a stage change or an end sent in between reached no page. The package dialog then kept the old stage and log until the next change, and a job that ended in the gap could look running.

## What changes

- The job list carries the jobs revision it was read at; the revision moves with every job change and line.
- Panel pages hand that revision back when they open their event stream; a page whose stream opens before its jobs read has answered hands back an empty one.
- When the stream connects, the panel sends that page each job that changed since the revision, whole with every line it holds, as a `job` event; for an empty revision it sends every job as the job list holds it. The page takes those lines in place of the ones it held.

## Capabilities

### Modified Capabilities

- `control-panel`: Job events sent before a page connects its event stream.

## Impact

A page opened or reconnected while a job runs shows that job's lines, stage and state as they stand once its stream connects. A page whose jobs did not change in between connects as before, with no extra event. Live job events, the job list and its retention are unchanged.
