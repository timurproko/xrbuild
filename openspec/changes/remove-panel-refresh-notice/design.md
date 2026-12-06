## Context

The developer-only asset watcher sends `assets-changed` on the existing panel stream. Request 1 removed the persistent toast and automatic reload path, keeping stylesheet replacement. Request 2 refines that decision: changed files a stylesheet swap cannot cover should use the existing bottom-left Restart item instead, without a toast or unsolicited reload.

## Goals / Non-Goals

**Goals:** Remove the complete toast/automatic-reload path and its exclusive helpers, endpoint and tests. Preserve stylesheet swapping and shared change-detection events. Reuse status-bar Restart for other changes, clearing when the new files load after an explicit restart. Keep the session local until the person says finished.

**Non-Goals:** Removing shared toast styling/components, changing normal launch behavior, adding another control or automatic reload policy, or stopping asset detection used by stylesheet updates.

## Decisions

- Loaded CSS (including imports) retains load-before-remove replacement and failure fallback. Non-CSS assets, CSS with no matching loaded link, and failed replacements mark the existing status-bar Restart.
- Store pending browser assets on the current document, independent of server freshness state. Polls and Apps state pushes cannot erase it; early events before the bar mounts are retained. A fresh document clears it without persistent storage.
- Pending browser assets give the existing Restart item priority over Update/Rebuild so the maintenance UI itself is current first. Normal priority resumes after loading the new document; existing job/install blockers still disable Restart with their normal reasons.
- Reuse the unchanged action in `navigation.js`: `restartPanelInPlace` requests `/api/restart`, waits for a new panel instance, then calls `replaceActiveDocument`, which replaces the same document URL. Static assets are served with `cache-control: no-store`; this already loads the changed browser files. No server-only limitation or extra reload fix is needed.
- Remove field/dialog tracking, filename accumulation, toast import/action and automatic reload decisions rather than hiding the toast.
- Remove `/api/panel-assets`: its only production consumer was the deleted automatic-reload job check.
- Preserve the watcher and `assets-changed` payload so stylesheet updates and any other listeners retain their existing signal.
- Keep shared toast CSS untouched: there are no styles exclusive to the removed notice; many unrelated panel notices use these rules.
- Replace positive toast/auto-reload tests with status-bar regressions for idle pages, running jobs, open dialogs and unsaved input. Cover poll resistance, early events, normal blockers, priority, failed/unmatched CSS, and a real replacement server plus fresh HTML/script load after clicking the existing action. Retain stylesheet and stream tests.

## Risks / Trade-offs

Script, HTML and data edits remain pending until an explicit Restart or manual document reload. The status flag is document-local; other open tabs retain their own pending state until they also load fresh files. Server edits still require Restart. Existing tabs need one manual refresh to adopt this client change; saving a file never triggers a page reload or server restart.

## Migration Plan

Deliver locally in the live session, manually refresh the preview once, and verify focused watcher/status-bar/browser regressions. Publish only at the session's explicit finished instruction. Reverting the second local commit restores request 1's silent behavior; reverting both restores the original behavior if requested.

## Artifact-plan failure diagnostics

Request 12 traces a private adapter's obsolete host inventory key: the canonical host and generated config are present and core verification succeeds, but its artifact plan rejects the old missing name. The normal checkout has the same contracts; do not repair private sources, add an alias or change build receipts. Trace read-only inventory lookups during artifact planning, preserving values, keys, frozen state and verification. On failure append at most eight valid unlisted paths, their staged locations and available canonical host/config keys; retain the cause and quarantine cleanup. Successful plans gain no warnings; unrelated errors remain unchanged. Validate Desktop real output and Headset's source/asset pipeline independently; missing Android prerequisites remain explicit rather than installed without consent.

## Approved automatic snapshot startup

Request 3 approves isolated copying of installed integrations rather than sharing the real workspace or exporting private sources. Fresh repository-mode launches (relative or absolute default `.xrbuild`, terminal or shortcut) delegate to the existing `tools/dev-panel` launcher before legacy selection can choose a writable main workspace. Linked worktrees discover their main checkout through Git metadata. Independent fresh checkouts configure `XRB_DEV_SOURCE`; explicit `--from` takes precedence in the development launcher. Missing source configuration refuses with guidance rather than silently showing only core integrations.

A small dependency-free selection module is shared by server startup, shortcut bootstrap and the existing launcher. It performs only reads, preserves direct user/independent-workspace/owned-private-clone behavior, and selects the existing per-checkout home snapshot. Bootstrap probes the same workspace/port the server will use, including its continuation arguments. Snapshot children carry the existing marker to prevent recursive delegation.

No second copier is introduced. Existing lease, path/link refusal, runtime mirroring, package metadata rebasing, reuse/explicit refresh and Update refusal remain unchanged. Request 11 corrects treating all `.xrb` data as cache: embedded project choices live in durable working generations there. On first copy/explicit refresh, discover only the source core's scoped projects through the existing read-only catalog, validate state through its existing reader, and copy each selected complete generation with the same copier. Exclude working dependencies/stores, old generations and leases; rebind ownership/marker paths and output keys to final snapshot paths, preserving the immutable source baseline for ordinary three-way source refresh. Refuse invalid or concurrently changed saved state instead of silently resetting it. Reuse never imports source project settings over development edits; older receipts warn to refresh with the existing backup policy. No plugin-specific app-settings rules change: app input/platform selection controls Hands visibility independently of built output, device readiness or snapshot Update policy. The wrapper retains the snapshot across in-panel restarts. Tests cover selection precedence, fresh linked and configured independent launches, source preservation, shortcut agreement, automatic provisioning and replacement-server restarts. Live acceptance checks the complete plugin catalog and a before/after source metadata inventory without committing any private inventory to core.

Differences from a normal run remain intentional: isolated settings/home/build output, no source write-back, Update disabled, explicit refresh for changed source payloads, and native compatibility checks may require a build in the snapshot. Request 8 adds that missing application/native readiness work to explicit startup preparation before serving; no devices or unconsented system installers are started.

## Hands and Debug favicons

A small shell-only module reads the page product/glyph attributes and calls the existing `setPageIdentity` helper used by Apps, Plugins and Design. It uses the shared glyph tint and updates on explicit theme or system palette changes. It does not depend on device/viewer/module readiness. Only Hands and Debug opt in; their glyphs are checked against the public plugin declarations. Other top-level/auxiliary documents with no meaningful favicon are reported, not changed in this request.

## Restart preparation and failure reporting

Request 5 is confirmed by the old server log (restart at 11:05:42) and the first snapshot receipt (ready at 11:07:23): a first-time transition into the isolated workspace took longer than the old unconditional 30-second ping loop. The preparing service returns no panel ping, so the browser misclassified active copying as failure. The common progress paragraph's one-line clamp hid the recovery sentence.

The restart waiter now checks the existing preparation endpoint when no panel identity answers. A recognized preparing response renews the unavailable allowance and reports preparation progress in the existing restart dialog (request 8 standardizes this as a real phase counter and named step); an explicit preparation failure reports its full reason. Once the new panel identity appears, the existing same-URL document replacement loads fresh UI. Requests are bounded; absence of both preparation and a replacement panel for the allowance produces recovery text. Restart paragraphs are scoped to wrap without line clamping.

Snapshot restarts already use the wrapper's exit-75 child loop under the same lease and isolated environment, without rerunning preparation or copying payloads. Keep that implementation rather than add another cache or copy path; the end-to-end startup test now checks unchanged snapshot receipt/binary identities and only one preparation entry across Restart.

## Preparation heading

Request 6 standardizes the static preparing page and the shared restart-preparation title on `Preparing workspace`. Browser assertions and the requirement delta use that exact wording; progress sentences and failure titles are otherwise unchanged.

## Rebuild ownership and restart races

Request 7's initial interruption was caused by this session's server switch: a confirmed Quit was accepted while Rebuild was active. That operational interruption is not attributed to the compiler or snapshot copier. The old native build ran in the panel process, and disposal did not drain its job; the exited panel left its host lock behind. The lock timestamp was later than snapshot creation, so it was not copied from the source. The old lock owner was proven absent and no compiler process using that cache remained. The first restarting response could also race client preflight and was rendered as a failed build; a shared one-line progress clamp hid its recovery summary.

New host locks record PID, OS birth identity when available and a token. Explicit Rebuild reclaims only an unchanged bounded ordinary lock with a proven-dead recorded owner; unknown, malformed, linked, replaced or live records stay protected. A temporary hard-link claim prevents compliant concurrent recoverers from unlinking a new owner; unknown hard links fail closed. Discovery remains read-only. Parent-bound IPC workers own native build locks, abort their owned command trees on parent loss and perform receipt/finally cleanup. Explicit shutdown drains maintenance before exit. API Restart and confirmed Quit both refuse active maintenance, including a recheck after request-body awaits; job admission already refuses pending restart.

The browser disables maintenance while following Restart, does not start Rebuild during that state, rechecks after preflight, and suppresses a transient restarting response rather than inventing a failed build. Real Rebuild summaries wrap fully. Snapshot copying excludes process locks and partial setup generations while retaining authored dependency lockfiles; existing snapshot caches are never indiscriminately deleted.

Targeted checks cover dead/live/replaced/unsafe ownership, post-failure release, IPC worker selection, shutdown draining, endpoint admission and preflight races, summary wrapping and transient copy omissions. Live acceptance performs one actual native Rebuild to its terminal result and reports any separate toolchain/dependency error without unrelated repair work.

## Complete preparation and shared stage titles

Request 8 means create/refresh the `.xrbuild-dev` snapshot as part of the panel's Preparing workspace flow, not recursively copy other snapshot caches into a new workspace. Copying was already inside that flow, but omitted build caches meant a fresh copy could still need component/dependency/native preparation. Close that gap with a separate isolated worker using the same ordered `Panel.preparations` recipe as Rebuild, with a startup request that prepares only missing/outdated entries. No parallel installer or copier is introduced. Startup can install/build the trusted copied/public graph; missing system prerequisites fail visibly, and devices/system installers are never started. The serving child is spawned only after this worker succeeds and therefore imports prepared modules fresh.

Five explicit phases report Checking workspace, Copying workspace, Copying prepared runtimes, Preparing application runtime and Starting panel. The runtime phase may refine its subtitle with the existing Rebuild step names. The page and restart dialog call the existing `setProgressTitle`/`progressLabel` helpers, so title and browser-tab counters follow build formatting exactly. File counts remain diagnostic API data rather than the primary subtitle. Reused snapshots still check runtime readiness, but in-panel Restart remains the existing child-only loop and runs no copy/readiness phase.

Acceptance uses an entirely new throwaway snapshot outside Git, retaining the live one: observe title counters, then require all installed plugin/project entries, successful host/component readiness and usable pages without a manual Rebuild. Retain proof outside core, stop the disposable panel, and compare the normal source inventory without writing it.

## Shared idle header rates

Request 9's computed comparison found equal shared padding, height, gap and weight, not a Hands CSS override. Hands rendered a separate span-based widget and used an em dash; Apps used a bold-value widget and an en dash. The longer glyph alone widened each idle chip in the live comparison.

`header-rates.js` owns stat/value/unit markup, idle text and formatting. Apps and Hands both mount it, retaining the existing shared `.stats-dock` CSS unchanged. Hands mounts the lightweight shell independently of viewer readiness; all its idle resets use the same en dash. Existing live precision, hand-off visibility, thresholds and tooltips remain caller-owned. Ordinary updates retain chip nodes to avoid hover churn.

Browser checks compare full computed dimensions, padding, gap, font properties and placeholder code points exactly in light/dark mode. The live comparison is retained outside core. Only Apps and Hands have header rates; Debug and the other surveyed core page headers do not gain any widget.

## Hidden Windows subprocesses

Request 10's desktop inspection confirmed the serving Node child and its Windows Terminal window were created in the same second. The existing launcher used inherited streams but omitted `windowsHide`; its single child-spawn site is also the exit-75 Restart replacement path. Set `windowsHide: true` and `detached: false` there without changing inherited stdout/stderr. Preparation/native commands already go through `runProcess`, which hides Windows children; OS identity/toolchain queries and ordinary silent restart helpers also already hide their subprocesses. Session-added/touched Node test launches are made hidden too.

The old wrapper keeps its loaded launcher implementation across child-only Restart, so adoption requires one clean Quit/relaunch of that wrapper, not merely a child restart. Then verify a normal status-bar Restart under the new wrapper. Read-only desktop enumeration checks visible Node/WindowsTerminal/OpenConsole/conhost windows before and after; retire only this task's server through its normal API, never unrelated terminal processes. Retain the output log and desktop proof outside core.

## Open Questions

None.
