## Context

The archive separates sanitized reports from the private capture directory. Results knows the run and its artifact IDs, and the paired file reader validates the exact sanitized report against the manifest. The test log currently includes computer and workspace details and can include private paths from raw host and panel output.

## Goals / Non-Goals

- Copy one saved report or test log as a Windows file and offer an explicit download when local clipboard access is unavailable.
- Keep the opened result to a report box and file rows. Preserve step outcomes, reasons and observations in the report itself.
- Keep the prerequisite checklist; remove its footer and retain anything actionable or data-sensitive as a row. Make shared compact checklist rows evenly spaced and stable across status changes.
- Align the running dialog's selected step text to the left and its status and Stop test to the same right edge as its preparation statuses.
- Do not change Recordings, the report text copy action, paired reader authorization or access to raw diagnostic captures.

## Decisions

- Build a ZIP on demand for a finalized run. Use the existing streaming ZIP writer, stage only the same shareable files as the visible rows, and rename the completed ZIP into place before serving it. Serialize with archive deletion and retention; keeping it inside the run folder makes both remove it.
- Record each accepted wearer answer before acknowledging it. The JSON report holds preset answers and marks custom observations; the private evidence checkpoint holds their original text. Do not write a second text file for new runs. For legacy `observations.txt`, keep the original but use the manifested observations for the shareable copy.
- Apply the compact checklist rows to Tests choices, suppressing the separators adjacent to highlighted rows. On entry, reveal the selected case in the sidebar's scroll container below its sticky group heading, without moving the page or reacting to normal scrolling.

- Resolve the selected finalized run and artifact on the server. Reuse archive ownership and file validation; do not accept paths from the page. Limit the transfer routes to the report and shareable check log. Require a deliberate same-origin action, and allow clipboard writes only for a local Windows panel request. Use the Windows file-drop format with the original filename, not a string or browser emulation; hold off duplicate in-flight work and show success only when the write completes. An unavailable or failed clipboard action leaves an explicit download for that row with a reason. Do not silently download or send files.
- Record the stopped or failed step, a safe reason and unrun selected steps, plus the exact paired-reader reference, in new reports covered by the existing manifest. Keep recorded answers and the header's outcome and duration. For older results, use recorded facts to present shareable artifacts without rewriting the paired reader's published report or exposing the private original log. Do not infer a failure cause that was never recorded.
- Keep useful diagnostic results and check progress when writing shareable check logs. Do not copy raw child, host or panel output indiscriminately; handle machine names, user and workspace paths, addresses and free text at the writer boundary. Keep raw captures and console automation local and out of the sharing routes.
- Remove the Prerequisites footer and its field from the definitions, keeping the existing checklist and any actionable or data-impact notes there, including app shutdown and local camera capture. Do not change the test steps or their requirements.
- Fix row size and vertical alignment in the shared compact setup checklist style, with matching top and bottom gaps. The same compact rows appear in Debug Tests preparation progress and saved files and Desktop setup dependency details. Leave full setup cards and license rows unchanged. Measure all Prerequisites row heights, both outer gaps and stability across status appearances, changes and removals in Chrome.
- Reuse the compact setup row in the running dialog, with the selected step on the left and the label and header action ending on the preparation list's right edge. Check Running, Waiting, Done and Failed in the same layout, including a long selected step name in a narrow dialog. Do not keep the live dialog open artificially after finalization.
- Present concise instructions and known errors at the dialog boundary, with an explicit log fallback for an unknown error. Leave the runner's error text and matching unchanged; preserve its technical diagnostic in the saved files with private details removed.
- Exercise the archive and routes and the browser UI through hosted checks. On an isolated Windows panel using disposable data, copy a filename with spaces, press twice in quick succession, paste into Explorer and into a local browser paste target, check the attached file, and restore the previous clipboard. If this requires the user's real clipboard rather than a disposable session, ask before using it. Pair the supplied stopped-run and prerequisite images with the built views and show the fallback state.

## Risks / Trade-offs

The clipboard belongs to the Windows session running the panel, not a remote browser. A clipboard held by another application can reject the write. A privacy-filtered log deliberately omits private transcript detail; moving it into chat remains an explicit action.
