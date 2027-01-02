## Context

Voice Assistant needs its voice models on the computer before an app using it can run. The panel drew that with warning
dots on several tabs and a Prerequisite label, and a run started without the models opened an error window. The check
was written for Voice Assistant alone, in the server's run admission and in the App card.

## Goals / Non-Goals

**Goals:**

- One declaration a library writes in `app.json` that drives Play, the dots and the server's refusal for any app.
- Keep the check on the server: the page only reads states and draws them.

**Non-Goals:**

- Letting a library run its own code to check an item: XR Build checks the ids it knows.
- Changing what Build refuses, what a download accepts, or the Android platform-tools licence steps.
- A row for required items in Debug Tests.

## Decisions

- **Declaration.** `componentLibrary.required` lists `{ id, label, subtab }`, at most 8, beside `parameters`. `subtab`
  names a `subtab: true` heading, so the item lives where its state and button are drawn. A separate list was chosen
  over a new parameter kind because an item has no value to save.
- **Checks by id.** The server keeps a map from id to a check returning needed, in progress, ready or failed; an unknown
  id reads failed, so an app written for a newer XR Build does not run half ready. `voice-models` is the only entry.
- **One source for the page.** `GET /api/projects/<id>/required-items` serves the states; the page keeps them per app,
  refreshes on job changes and saved settings, and derives Play's tooltip and the dots from them.
- **Refusal.** Run admission throws a 409 with `details.reason: 'required-items'` and the waiting items. The page opens
  the item's small tab for that reason and shows no error window; other failures keep it.

## Risks / Trade-offs

- [The page's states lag the server] → The server still refuses, and the page refreshes and opens the tab.
- [An item's view is library-specific] → The App card draws a known id's own view and a plain notice for any other.
