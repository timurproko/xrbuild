# OpenSpec pull requests

A pull request that carries an OpenSpec change passes the delivery promotion job only when its description has the
version 3 layout and links exactly one active change. The shared workflow checks this; this page records the layout
the repository's pull requests use. A refusal names its rule, such as `missing-implementation-association` (Automation
does not link the change) or a `draft-acceptance-checklist-*` code (the Acceptance section breaks a rule below).

## Layout

Use this order. Sections appear once each; nothing follows `## Automation`.

````markdown
## Proposal

One or two sentences: what changes and why.

## Implementation

- [ ] First delivered outcome, written as a result.
- [ ] Second delivered outcome, written as a result.

## Acceptance

- First behavior that now holds for people using the app.
- Second behavior that now holds.

## Automation

<details>
<summary>Used by CI to link this PR to its OpenSpec change</summary>

```openspec-implementation
{"version": 3, "change": "<change-id>"}
```

</details>
````

- **Proposal** is the first line. One or two sentences, no bullets or headings.
- **Implementation** holds checkboxes. Each is one line of 20 to 300 bytes naming a delivered code outcome, with no
  duplicates, URLs, `@` mentions, HTML or angle-bracket placeholders, and no generic item about CI, review or merge.
  Do not start an item with Manually, Validate, Verify, Confirm, Prove, Run or Test.
- **Acceptance** is added before the last outcome is ticked, not while the work is open. It holds one to ten plain
  bullets (no checkboxes) saying what now holds, each one line of 20 to 300 bytes under the same content rules.
- **Automation** keeps the summary line above and a fenced `openspec-implementation` block with only `version` and
  `change`. The change id is the folder name under `openspec/changes/`, not a path.

## Association

- A pull request that adds or edits an active change under `openspec/changes/<change-id>/` links exactly that change
  in Automation. Two active changes need two pull requests.
- Historical edits under `openspec/changes/archive/` do not count and may appear with one active change.
- A pull request that links no change omits the whole Automation section. Archive-only pull requests are ordinary.
- The bot never edits the description. Correct it on the pull request itself, then rerun the check below.

## Check

Run the check from the task's worktree before publishing, and again after the last edit to the description:

```sh
delivery check-body --body-file .artifacts/pr-body.md          # before the pull request exists
delivery check-body --body-file .artifacts/pr-body.md --final # before the last outcome is ticked
delivery check-body --pr <number> --final                      # the remote description and pushed head
```

`--final` also runs the pinned OpenSpec validation. Use `delivery openspec`, not a global `openspec`, for any
validation by hand. A green `check-body` run is the evidence the promotion job will read the same layout.
