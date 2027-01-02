## Current behavior

Both tests share a runner with three selectable parts: Live Pointer, Realistic models and Live Input. The runner records what the page showed while each question was open but discards the answer before summarizing. Only the independent dot-distance and saved-settings checks create failures. The split's declared estimates are 234 and 161 seconds from Play; neither needs a measuring hold after an answer.

## Decisions

- Pair each concise question with the specific evidence it needs. Judge Yes or No only from that window, not a neighboring question, a launch setting or a settings write. Use input counts for active inputs and fresh runtime evidence for what was drawn or what interacted. Add only any narrowly scoped page signals needed for an existing observation, gated to the debug copy; do not infer button movement, appearance or a successful press from counts. Where the page cannot distinguish the answer, report it as unconfirmed rather than guessing.
- Align the visible and logged wording. Yes means the expected outcome, No its opposite. Offer Other only where a specific answer fits neither button and the page cannot read it. Do not copy Other's free text into verdicts or diagnostic rows; it remains an observation, not machine-verified evidence. Moving on is not an answer.
- Use the existing per-step fault and missing-result channels so a contradiction fails and missing evidence makes the affected step incomplete. Leave the existing dot-distance and saved/temporary-setting faults intact, and retain older report readability.
- Do not add post-answer holds or launches. Keep both sets of wearer actions within their existing Play-to-results budgets, with the shared wear limit unchanged.
- Main's Voice microphone path has five numbered lines: finding the panel, starting, stopping, reading the logs and results. The engine also keeps the total at least as large as the step being logged, so `Step 5 of 4: results` cannot be printed by this version. No Voice microphone change is needed on that evidence.

## Validation

Use deterministic engine fixtures for both test IDs: readings only within the right question, contradicted Yes and No, missing evidence, independently broken dot or saved settings, and selected-step attribution. Check the visible question copy and answer choices through the existing dialog tests, and retain the declared duration checks without waiting real minutes. Use hosted CI first. Do not claim a worn-headset timing from the fixture or the estimates.
