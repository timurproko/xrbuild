# Tasks

These groups match the draft PR's Implementation outcomes in order.

## 1. Update checks untracked collisions for incoming paths only

- [ ] 1.1 Limit the untracked listing to incoming paths and non-folder parents, in bounded command lines, keeping every existing refusal; tests cover unrelated ignored trees, file-versus-folder and case collisions and batching.
- [ ] 1.2 Stop accumulating unstreamed raw Git output through the line splitter while keeping failure messages and streamed callers; tests cover both.

## 2. Status bar shows only the highest-priority maintenance action

- [ ] 2.1 Replace the Restart-only hiding rule with Update, Rebuild, Restart priority in `status-bar.js`, keeping reasons, blockers and page-forced states.
- [ ] 2.2 Update the status bar browser test for the priority states, including a running Update and nothing needed.
- [ ] 2.3 Align the design-system notes and README wording with the single visible action.
