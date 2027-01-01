# Design

## Context

Opened by the flaky-test triage from the tests that passed only on a retry. The workflow did not edit the default branch.

## Decisions

- To be written once each cause is known: what flaked, why, and the smallest safe fix.

## Evidence

- `packages/control-panel/test/agents-section-browser.test.ts` > `App AI shows the Hands-style Local only status for either packaging cause and follows Plugins live`
  - [run 53088213632](https://github.com/timurproko/xrbuild/actions/runs/53088213632), pull request #823
- `packages/control-panel/test/design-scrollbars-browser.test.ts` > `Apps and Design Main use the same layout templates, card rhythm and document scrollbar track`
  - [run 53088213632](https://github.com/timurproko/xrbuild/actions/runs/53088213632), pull request #823
- `packages/control-panel/test/plugin-discovery-freshness.test.ts` > `a plugin change found while a job runs loads within seconds of the job ending`
  - [run 53088213632](https://github.com/timurproko/xrbuild/actions/runs/53088213632), pull request #823
- `packages/control-panel/test/plugin-discovery-freshness.test.ts` > `page reads within the freshness window reuse the last discovery, and an action still rescans first`
  - [run 53088213632](https://github.com/timurproko/xrbuild/actions/runs/53088213632), pull request #823
- `packages/control-panel/test/screenshots-browser.test.ts` > `each recording is one card: picture edge to edge, marks together top right, the sidebar row's selected and hovered looks in both themes, a selection the arrows move, the focus ring outside, Cannot be shown for a broken photo`
  - [run 53074775606](https://github.com/timurproko/xrbuild/actions/runs/53074775606), pull request #812
