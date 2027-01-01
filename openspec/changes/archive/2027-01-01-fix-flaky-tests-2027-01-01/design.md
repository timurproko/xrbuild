# Design

## Context

Opened by the flaky-test triage from the tests that passed only on a retry. The workflow did not edit the default branch.
A sixth test, found failing once on pull request #860 and passing on its next run, joined the list.

A retry of a pull request's CI does not test the version its first attempt tested: it merges the pull request onto the
default branch as it is then (`Checked out locally verified test merge` in the retry's log). A test that the default
branch broke and then fixed between the two attempts therefore looks flaky.

## Decisions

- **Four tests of run 53088213632 were broken on main, not flaky.** Attempt 1 tested pull request #823 merged onto main
  at `ed4eed92`. Two earlier main commits had changed the panel on purpose: `f5121b60f` (settings writes, the layout save
  among them, answer without a plugin scan) and `3f17a8c2e` (Apps stacks its list above its cards below 758 px). The two
  discovery freshness tests used the layout save as their action, so they saw no rescan; the App AI badge test measured at
  740 px and the Design layout test at a width that now stacks. The retry merged onto main at `5b5ddabef`, which had
  brought all four tests in step, so they passed. Main fixed them in `5b5ddabef` (the discovery tests remove a missing
  package, an action that rescans first; the badge test narrows to 480 px), and `0afa9c9e3` compares Design with Apps at
  390 px on every shared measure again. Nothing is left to change here.
- **The recording card test (run 53074775606) was a real flake, fixed on main.** Both attempts tested the same main: the
  commits between them touched neither the test nor the panel page. The sidebar was drawn anew every 30 s and on each list
  update, replacing its rows; a row read across a redraw had left the page, so every part of its look read empty, which is
  the failure's expected column. Main fixed it in `11d1c0b35` (the test reads the row still in the page, once it is
  hovered) and `f1bf12971` (the sidebar keeps its rows during a refresh).
- **The old preview profile test depended on a real process read.** It called `removeOldPreviewProfiles` with the real
  PowerShell read of the running programs, which has a 15 s limit. On a busy runner that read took longer; the clean-up
  then rightly removes nothing, and the test failed after 15,068 ms. The test now answers that read with the command lines
  Windows reports while a browser runs with the named profile (its main and renderer processes), as the launch test
  beside it answers it with an empty list. The limit, the clean-up and both assertions are unchanged, and the test also
  checks that the running programs were read once.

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
- `packages/control-panel/test/preview-browser-exit.test.ts` > `old preview profiles that no running process names are removed, and one a running browser names stays`
  - [run 53120502155](https://github.com/timurproko/xrbuild/actions/runs/53120502155), pull request #860
- Run 53088213632: attempt 1 checked out the merge onto `ed4eed92`; attempt 2 logged `Checked out locally verified test
  merge` with base `5b5ddabef`. The discovery tests as they were at `ed4eed92` fail both, every time, against today's
  server.
