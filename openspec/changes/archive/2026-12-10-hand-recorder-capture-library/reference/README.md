# Approved hand-recorder UX reference

Open [recorder-proposal.html](recorder-proposal.html) directly in a browser. It is the portable export of the approved recorder mock: ten drawer states and four Record button states, with local CSS/scripts inlined. It needs no server, review session, network or installation. Its links to this README, [the JSON example](recording-example.json) and [the sanitized investigation](investigation.md) remain relative.

**Authority:** where the mock differs from specification text, the specification text and the eleven settled decisions below win. The approved [proposal](../proposal.md), [design](../design.md) and [spec deltas](../specs/hand-recorder/spec.md) define delivery scope. All sample names, times, identifiers, poses, counters and file operations are synthetic illustrations, not recordings or evidence that a provider or replay path works. The animation's loop is illustrative: actual playback ends at Out and returns to realtime.

## Eleven settled decisions

1. Record sits immediately after Pause in the top bar. Its round icon is red when available and grey when disabled. During capture it keeps that icon, pressed, with plain red **Recording**; **Saving** is plain. Status labels are capitalized, with no top-bar timer or dots.
2. Record is enabled only while a hand provider really produces valid fresh data for a running Hand app or Hands session. Valid empty hand sets are data; a running flag alone is insufficient.
3. **Recordings** is a tab in the existing console beside Jobs / Logs / Debug, opened from the status bar. Its standard empty note is **No recordings yet.**
4. Rows are flat and contain only name and time range. Rename is in place like the Apps name editor. There is no disclosure, details, status chip or per-row action button.
5. Selection is singular. Delete targets that recording after the standard **Delete recording?** confirmation, with its name as the muted description and **Cancel / Delete**.
6. One global transport stays below the drawer toolbar: **Play**, **Stop**, one position track with **In/Out** handles and a time readout, acting on the selected item.
7. During capture the strip shows the live take: advancing red head and **current / maximum**, without In/Out or available Play. At maximum it automatically saves and selects the new item.
8. Playback supplies raw hand input instead of realtime to the already-running Hands module or compatible managed app. Its current preset, correction, filters, interaction and mesh remain authoritative. Stop/end returns to fresh realtime. Play needs an eligible running consumer. No separate player, viewport changes, layer chooser, A/B or analysis.
9. Files are readable versioned raw JSON under **`<XR Build home>/recordings`**, using the server-resolved integration home, never a hard-coded author path or separately selected projects directory. Isolated development homes have independent libraries.
10. The recorder is a core-owned embedded plugin with standard plugin Settings, including **Max clip duration (seconds)**: approved default **120**, range **5–600**, step **1**. The backend pins each take's limit and enforces its monotonic deadline independently of rendering, visibility and incoming frames.
11. If the owning app or Hands target stops during capture, automatically finish and save; no confirmation is added to target stop or the duration limit.

## Later explicitly approved UI refinements

The person subsequently clarified the same PR's UI, overriding the exported mock where these details differ:
- With zero recordings, only the standard centered **No recordings yet.** note fills the body; no transport is rendered. The trash action stays disabled like empty Logs' Clear action, with tooltip exactly **Delete** and a meaningful separate accessible name.
- Play/Stop have visible labels and **no tooltip**, enabled or disabled, and no explanation is moved into another visible element.
- **Ready** remains visible in every idle shared run header. One fixed status slot fits Recording/Saving and the other standard captions without moving Play/Pause/Record or uncentering the pill.
- A closed panel is not a recorder error: polling pauses quietly and resumes through existing session recovery. **Session closed** retains its title/icon/backdrop/indicator but has no buttons and describes only the panel origin URL. Native Escape dismisses it; automatic reload on recovery remains.

These refinements add a third UI-polish outcome; raw tap/capture/playback remain separate. The original eleven decisions above remain the historical end-state reference, not a claim that every exported fixture depicts these later refinements.

## Approved delivery boundary

The person narrowed this change after the original plan: **this PR delivers neutral published extension slots, the embedded plugin's Settings/local library UI and the later approved UI-polish outcome above**. Record and Play remain honestly unavailable; the eleven settled end-state UX decisions above are unchanged.

**Raw native publication tap, capture wiring/saving/current-max feedback, Hands playback and managed-app playback are separate changes/PRs with separate owners and plans.** This supersedes the earlier capture-first three-PR grouping illustrated in the exported mock without altering its visuals. Recording/playing fixtures depict future scope, not working backend functionality here.

Core PR 175 has merged and its published API was rechecked before implementation; the old dependency hold is satisfied. See the current proposal/design/tasks for the exact two-outcome scope.

## Portable-copy cleanup

- Exported with the artifact export command; retained the snapshot of the repository's own shared design-system CSS, inline name editor and proposal fixture scripts so the approved appearance travels with the plan. These are reference-only bytes, not new production modules or an implementation import pattern.
- Replaced the author-specific storage example with `<XR Build home>/recordings` and a prohibited synthetic provider label with the neutral **Example tracker**.
- Removed review annotations, decision-submission/clipboard transport and obsolete open questions; the settled values above replace them without changing drawer/button visuals.
- Removed links to machine-local screenshots, report and validation receipts rather than publishing them. Kept only the reviewed relative companions.
- Replaced the remote syntax-highlighting dependency with a plain local JSON excerpt. No external stylesheet, script, font or image is loaded.
- The investigation is a public-source summary: private repository/source inventories, workstation paths, unrelated engine comparisons, private plugin revisions and runtime-specific names are omitted. No private code or assets were copied.

None of this material proves native pre-drop fidelity, file durability, backend deadline enforcement, recorded-source adoption or clock/gesture/mesh safety. Those remain explicit tests and acceptance work for the separate raw-tap, capture and playback changes.
