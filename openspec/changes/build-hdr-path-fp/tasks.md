# Tasks

## 1. Binary path detection

- [ ] 1.1 Port the binary UNC boundary fix and synthetic HDR tests; run delivery gates, vendor gates and the planted negative cases for Desktop and Source export.

## 2. Maintenance priority

- [ ] 2.1 Port the single maintenance action and More menu behavior, updating design-system guidance; run status bar, navigation and freshness tests including the browser cases and failed Update priority.

## 3. Drawer scroll layout

- [ ] 3.1 Port the panel-only stylesheet and independent scrolling behavior; run real-browser drawer and reload tests and verify prerequisite resource production and packaged setup against the upstream audit pins.

## 4. Plugin discovery

- [ ] 4.1 Integrate non-blocking discovery responses and retry/status behavior with the current Run settings and preset menu, preserving preview and shutdown handling. Update discovery guidance and run slow-discovery, session, extension and Update admission tests.
- [ ] 4.2 Run the portable Run settings, preset wiring and delivery parity regressions with the reconciled control panel.

## 5. Fullscreen Debug X

- [ ] 5.1 Port the guarded mouse-only close target, mono cursor and stereo screen-plane rendering, including 1080p and 2160p sizing at both device pixel ratios. Cover both eye layouts with targeted runtime tests and document the physical sizing rule.

## 6. 3D confirmation and UI suspension

- [ ] 6.1 Port the Kit dialog, input ownership and whole-group app UI suspension. Document UI registration and run the runtime close, cursor, stereo and Kit dialog tests including Cancel restoration and Confirm once.

## 7. Shared error dialog for Update

- [ ] 7.1 Once the live integration is complete, add one reusable error dialog for generic errors and failed Update, with complete structured failure diagnostics, Retry and Close, and no duplicate tooltip. Cover a long file list, partial success, real clipboard copy, and Retry/Close behavior without changing restart/cancellation flows.
- [ ] 7.2 Document the component in the design system and exercise it in the Dialogs gallery browser test. Keep this as a separate implementation commit from the live fixes.
- [ ] 7.3 Run final focused typecheck, diff checks and name guard on the integrated branch and record targeted results in the handoff.
