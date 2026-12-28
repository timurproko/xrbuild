## Decisions

- Hiding is decided by the shared per-platform hand availability the Hands section already uses. While plugin facts are
  pending the saved Hands still shows checked under its own name, so it does not blink out and back on reload.
- An edit of the Input field writes the shown choices plus every saved choice the field does not show, so hiding never
  deletes the saved Hands.
- Run admission for a managed native run or Browser preview drops Hand for any unavailable tracker (mismatch, missing,
  disabled or not chosen) and adds a notice the run log prints once. A deleted Hands preset still refuses, and Publish,
  Build and Export keep their own rules.
- Run controls follow console tabs in the panel extension host, for every plugin owner: hidden while the owner has
  console tabs and none of them is ticked under Panels.
- Job titles are capitalized where each is defined; the job runner does not rewrite titles.
