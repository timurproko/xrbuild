# Design

## Context

See proposal.md for motivation. `openMeshSetup()` uses the shared progress and Rebuild classes. Today the shared column gap defaults to 20px; Rebuild adds a 64px minimum header and a log height of min(33vh, 280px). The setup file group adds a further 16px top margin and Install/Cancel live in a separate footer. Its file group has a display rule that must respect the hidden attribute explicitly.

The control-panel specification requires fixed-height streaming logs. The approved visual reference instead calls for compact content-fit prerequisite details, approximately 112–168px high. This is a shared variant, not a reason to shrink every streaming job log.

## Goals / Non-Goals

**Goals:** Shared token-owned geometry; compact setup details; predictable file/action alignment; preserved native dialog and job behavior.

**Non-Goals:** Runtime installation changes, new APIs, packaged-app behavior, automatic downloads, changing copy contents, or altering any files owned by the parallel hand-package pipeline PR.

## Decisions

### Shared section rhythm, reusable compact details

Define the shared dialog gap from design-system spacing tokens, about 16px (the current 12px stack plus 4px field tokens). Remove additive section margins, including the setup file group's margin. Keep layout primitives and compact header/icon/log rules in `design-system.css`, documented in `DESIGN-SYSTEM.md`; do not copy the reference's stage-scoped pixel overrides into product CSS.

Expose an opt-in shared compact-details modifier for setup: natural header height, centered icon without its old bottom offset, and auto-height output bounded near the reference's 112–168px range with overflow scrolling. Keep Copy positioned by the existing copy-block component. Rebuild and job progress inherit the shared section rhythm but retain fixed-height logs and existing action rows. This resolves the existing fixed-log contract without making prerequisite compactness a one-off product skin.

Alternative rejected: globally shorten Rebuild/job logs, which conflicts with the documented stable streaming layout. Also rejected: CSS overrides scoped only to the mesh dialog, which would duplicate the shared template's visual ownership.

### One setup action slot

Restructure the setup bottom section so the optional label and picker/name are separate from the always-available trailing action slot. Install and Cancel share the same row and right-aligned slot, with centered captions. No-file plans hide only file-specific elements, not the action slot. Use existing data selectors/listeners and native file input; bound the name with ellipsis and its existing full-name tooltip.

After success, hide the whole bottom section, explicitly ensuring display rules do not override hidden. Preserve failure presentation and cancellation/resume state transitions rather than adding new retry semantics. Keep corner X/Escape handling, modal focus containment and copy wiring; ensure focus stays in a visible control if completion hides the focused action.

Alternative rejected: moving controls between different DOM parents per state, which complicates focus and risks duplicate listeners.

## Risks / Trade-offs

- Shared gap changes affect maintenance and setup consumers → cover Rebuild and job progress geometry and retain their streaming-log size and action semantics.
- Flex/grid display can defeat hidden → explicit hidden-state coverage for no-file and completed states.
- A long file name can consume action width → shrink only the name column, retain full-name tooltip, check narrow windows.
- Short logs can move the lower row as output grows → bound compact output as requested; keep stable streaming size for non-compact maintenance dialogs.
- Mocked jobs cannot prove installation on hardware → exercise the real exported dialog against in-memory setup/job responses without installing anything; report that validation boundary.

## Validation and Evidence

Extend `hand-mesh-setup-browser.test.ts` to cover input/no-input, idle/running/done/failed, cancel-then-resume, refresh/Reinstall, keyboard/X/Escape, Copy, long names and short/long logs. Assert real element geometry, bounded scrolling and no horizontal overflow in light/dark at normal and narrow sizes. Keep assertions proportional and use neutral synthetic data.

Run only focused setup-browser, design-system, Rebuild and job-log tests. Capture before/after screenshots of the actual `openMeshSetup()` dialog, not the approved static mock, with short and long output in both themes and a narrow long-file-name view. Store evidence and disposable browser/server output in the assigned external task folder. Stop every started browser/server before reporting. No implementation evidence is claimed during this plan-only handoff.

## Migration Plan

No settings/data migration or dependencies. Deploy with the panel's normal UI files. Rollback reverts the UI and focused tests; installation/job state and APIs remain unchanged.
