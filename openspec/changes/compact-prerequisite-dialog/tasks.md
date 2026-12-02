# Tasks

## 1. Shared compact progress geometry

- [ ] 1.1 Set the shared progress section gap from design-system spacing tokens to about 16px and remove additive section margins; assert equal visible section gaps in focused design-system/browser coverage.
- [ ] 1.2 Add the reusable compact-details header/log modifier with bounded content sizing, scrolling and preserved Copy positioning; cover short/long output and both themes with real-browser geometry assertions.
- [ ] 1.3 Document the shared variant in ui/DESIGN-SYSTEM.md and retain Rebuild/job fixed-height logs and action behavior; run focused design-system, Rebuild and job-log tests and inspect their real dialogs for consistent spacing.

## 2. Prerequisite file and action states

- [ ] 2.1 Apply the shared variant and place Install/running Cancel in one centered-caption trailing slot beside Choose file, with an action-only no-file row; cover required-file gating, long names and narrow windows in the setup browser test.
- [ ] 2.2 Hide the complete file/action section on success without defeating hidden semantics, preserving visible focus and header/details/Copy/X; cover completed input/no-input layouts and keyboard navigation in the setup browser test.
- [ ] 2.3 Preserve idle/running/done/failed icons, picker and Copy behavior, Cancel versus X/Escape, cancel-then-resume, refresh and Reinstall; extend and run the focused setup-browser regression scenarios.
- [ ] 2.4 Capture before/after screenshots of the real exported setup dialog for both themes, short/long logs and a narrow long-file-name view in the external task evidence folder; report focused command results and maintenance-dialog differences, and stop all disposable browser/server instances.
