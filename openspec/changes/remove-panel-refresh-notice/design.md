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

## Approved automatic snapshot startup

Request 3 approves isolated copying of installed integrations rather than sharing the real workspace or exporting private sources. Fresh repository-mode launches (relative or absolute default `.xrbuild`, terminal or shortcut) delegate to the existing `tools/dev-panel` launcher before legacy selection can choose a writable main workspace. Linked worktrees discover their main checkout through Git metadata. Independent fresh checkouts configure `XRB_DEV_SOURCE`; explicit `--from` takes precedence in the development launcher. Missing source configuration refuses with guidance rather than silently showing only core integrations.

A small dependency-free selection module is shared by server startup, shortcut bootstrap and the existing launcher. It performs only reads, preserves direct user/independent-workspace/owned-private-clone behavior, and selects the existing per-checkout home snapshot. Bootstrap probes the same workspace/port the server will use, including its continuation arguments. Snapshot children carry the existing marker to prevent recursive delegation.

No second copier is introduced. Existing lease, path/link refusal, runtime mirroring, package metadata rebasing, reuse/explicit refresh and Update refusal remain unchanged. The wrapper retains the snapshot across in-panel restarts. Tests cover selection precedence, fresh linked and configured independent launches, source preservation, shortcut agreement, automatic provisioning and replacement-server restarts. Live acceptance checks the complete plugin catalog and a before/after source metadata inventory without committing any private inventory to core.

Differences from a normal run remain intentional: isolated settings/home/build output, no source write-back, Update disabled, explicit refresh for changed source payloads, and native compatibility checks may require a build in the snapshot. No devices or native builds are started by provisioning.

## Hands and Debug favicons

A small shell-only module reads the page product/glyph attributes and calls the existing `setPageIdentity` helper used by Apps, Plugins and Design. It uses the shared glyph tint and updates on explicit theme or system palette changes. It does not depend on device/viewer/module readiness. Only Hands and Debug opt in; their glyphs are checked against the public plugin declarations. Other top-level/auxiliary documents with no meaningful favicon are reported, not changed in this request.

## Restart preparation and failure reporting

Request 5 is confirmed by the old server log (restart at 11:05:42) and the first snapshot receipt (ready at 11:07:23): a first-time transition into the isolated workspace took longer than the old unconditional 30-second ping loop. The preparing service returns no panel ping, so the browser misclassified active copying as failure. The common progress paragraph's one-line clamp hid the recovery sentence.

The restart waiter now checks the existing preparation endpoint when no panel identity answers. A recognized preparing response renews the unavailable allowance and reports the real count/step in the existing restart dialog; an explicit preparation failure reports its full reason. Once the new panel identity appears, the existing same-URL document replacement loads fresh UI. Requests are bounded; absence of both preparation and a replacement panel for the allowance produces recovery text. Restart paragraphs are scoped to wrap without line clamping.

Snapshot restarts already use the wrapper's exit-75 child loop under the same lease and isolated environment, without rerunning preparation or copying payloads. Keep that implementation rather than add another cache or copy path; the end-to-end startup test now checks unchanged snapshot receipt/binary identities and only one preparation entry across Restart.

## Preparation heading

Request 6 standardizes the static preparing page and the shared restart-preparation title on `Preparing workspace`. Browser assertions and the requirement delta use that exact wording; progress sentences and failure titles are otherwise unchanged.

## Open Questions

None.
