# UI Kit step names, loading sheets and a swappable stepper; Hands hidden where it cannot run

## Why

Apps showed "Hands (unavailable)" in the Input dropdown on platforms where the chosen hand source cannot run; users
do not need that choice there. Apps built on the UI Kit also need named stepper positions, a modal loading sheet with
progress, and a way to reuse the UI Kit layout with their own stepper, for example to switch what the hands draw.

## What changes

- The Apps Input dropdown lists Hands only where it can run. Elsewhere Hands is not listed or named in the summary and
  no explanation is shown; a saved Hands choice stays saved and returns on a platform that runs it.
- The dropdown's busy spinner is vertically centred.
- Panel dialogs close and answer again: Cancel closes them and confirming (such as Delete project) runs the action.
- Delete project keeps its dialog open with both buttons disabled until the folder is gone and the list is refreshed, then closes as the project leaves the list; a running delete cannot be cancelled.
- Rebuild refreshes an app completely: it reinstalls so replaced local file: dependencies are copied again, and clears the dev server's dependency cache so the next dev start uses current code.
- A component rebuild interrupted by a stopped panel no longer blocks Rebuild: its leftover lock is recovered, and other lock errors say in one line what to do.
- The header fps and Hz meters stay at – until a started app draws steadily, so neither the last run's numbers nor warm-up readings flash up.
- Saved settings lock and unlock with the run, dropdowns included, so a locked field can no longer save an empty value; a rejected save names the setting and why.
- Restart, Rebuild and Update move from the header and menu to a status bar along the bottom of every page: each shows only while needed, disabled with the reason while blocked; Restart hides while Rebuild is needed and a successful Rebuild restarts the panel when needed.
- Jobs, Logs and Debug move from the Apps page's right card and the Hands Log tab into one console drawer opened from the status bar on every page, with select-to-filter chips, Hands lines kept by the panel, the running app's Debug anywhere (its in-app overlay becomes an Overlay switch in the app's Settings), and no Hands group on Headset.
- Console chips read in a meaningful order, an open drawer lets the page scroll content out from under it, and it casts a clear shadow.
- Every page shares one edge rule: equal bottom padding above the status bar, scrollbars inside their content area and behind the header and drawer, soft fades only while content is hidden past an edge, checkboxes styled like fields, switches hovering like them, and colour pickers ringed with the field fill.
- Headset setup's toolchain settings are no longer shown in Settings; setup writes them, and its messages point to Headset setup.
- The Build tab shows the saved package title, and packaging a mesh layer whose plugin declares no package files says so in one line.
- Stopping reads yellow like Starting, in the header run status and the Apps list dot; red stays for failures.
- UI Kit stepped sliders accept step names: the names set the step count, appear above the track and read as status.
- UI Kit dialogs can show loading progress (a bar filled from its left edge, or a round spinner while unknown), omit the Close button and update their text.
- The UI Kit scene accepts a replacement for its bottom-left stepper, keeping its layout, and can reveal its controls by flying them in from outside the view.

## Impact

Control panel Apps page, dialogs, status bar, activity console, Hands page, Rebuild and package build; runtime UI Kit
Slider and Dialog; UI Kit app scene and public entry. An app that uses these lives in the private workspace and is delivered separately.
