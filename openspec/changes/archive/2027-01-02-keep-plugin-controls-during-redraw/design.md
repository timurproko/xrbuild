## Context

Settings and Plugins publish new menu and form elements from the same plugin inventory. Imperative controls are rebuilt to reflect saved values, which detaches an open popup's anchor.

## Decisions

- Use the same interaction guard for both pages' content. Background draws coalesce while a control is in use, then render from the latest inventory. Explicit navigation does not wait on a control in the old view.
- The sidebar can still receive inventory updates. A delayed write uses the newly read values for fields the person did not change, rather than submitting the old copy alongside their choice.

- A source dropdown keeps the picked source as a draft until submitted, unless the saved source or available origins change.

## Risks / Trade-offs

While the interaction is open, the content keeps its last displayed values. A newer background read does not move a choice under the pointer.
