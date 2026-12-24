## Context

The hand timeline is an opt-in, 60-second, bounded capture on the managed Windows desktop path. The page sends records through `__APP_HOST__.handTimeline(kind, id, related, detail, at, end)`; the renderer checks them, counts them against a per-document quota and passes them to the browser process, which stamps the document and puts them into the host's buffer. The panel parses the export, and the PC checks script summarises it. The replay benchmark in `packages/sdk/test/hand-steps.test.ts` measures how evenly the drawn wrist steps against the rig wrist's true path.

## Decisions

- **The wrist rides the hand timeline.** Drawn positions join the existing draw IDs and display targets in one export, so a PC check needs no second transport and the measurement shares the timeline's clock. The page sends it only while the timeline is active.
- **The tracker's wrist is the truth.** On the PC there is no rig. Each admitted pose's wrist, at its capture time on the host clock, gives the path; each point is the mean of the 7 poses centred on it within 70 ms, as the replay smooths tracker noise, read at each draw's display target. Capture times are frame arrivals, a few ms after exposure, so the lag reads slightly short.
- **The wrist only.** A record carries the wrist alone, `keypoints[0]`, in integer micrometres in the panel frame. Hand meshes and hand input read nothing new: the page records the hands it already drew.
- **Strict page records.** The renderer and the browser accept 6 numbers for the page's timing kinds and 9 for the two wrist kinds, and refuse a position that is not finite or lies beyond 100 m. A host built before this change takes only 6 numbers, so it ignores a wrist record and keeps every timing record.
- **Capacity.** A CUDA capture on the PC held about 47,000 records in 60 s; with tracking at 60 fps it reaches about 60,000 before any wrist. A drawn and a tracker wrist per frame add about 7,200 records per hand at 60 fps, so the buffer holds 131,072 records and each document may send 65,536. The buffer is reserved only for an opted-in capture, about 7 MB.
- **Old exports.** The drops array has one entry per kind; an older export has 16 and a new one 18. The panel accepts both, and the script reads 16 as a host that records no wrist and says to update and rebuild.
- **Summary only for `delay` and `sync`.** These print the whole timeline summary; `scene` keeps its per-level delay figures.

## Risks / Trade-offs

- The measure uses the tracker's own wrist as truth, so tracker noise beyond what the 7-pose mean removes shows as step error; it compares one build or setting against another on the same PC, not against the replay's absolute numbers.
- A capture still drops records beyond 131,072; the drops array shows which kinds.
- The hand-display-timeline purpose says the timeline records no pose content; it now records the wrist. A delta cannot change a specification's purpose, so that sentence stays until the purpose is edited on its own; the requirements here say what is recorded.
