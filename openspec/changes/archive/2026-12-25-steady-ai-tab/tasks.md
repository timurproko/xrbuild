# Tasks

## 1. The AI tab redraws only when its answer changes

- [x] 1.1 Keep the last AI answer for each app outside the settings cards, read again on mount with one shared read, and drop reads that overlapped a save.
- [x] 1.2 Cover redraws and a changed answer in the AI tab browser tests.

## 2. Controls before the first answer

- [x] 2.1 Draw the normal controls before the first answer, disabled, with Refreshing in Provider and Model, and cover it in a browser test.

## 3. Number fields

- [x] 3.1 Put Tokens per call and Calls per minute in one compact group.

## 4. Note

- [x] 4.1 Make the note one sentence without a link.

## 5. AI settings in the App card

- [x] 5.1 Draw the AI tab as an App card section and stop registering it as a Runtime section.
- [x] 5.2 Update the browser tests that list the Runtime or App card sections.
- [x] 5.3 Draw the App card's AI tab without waiting for the app's run view, so a saved AI tab survives the wait for the plugin list.

## 6. Run presets leave AI settings alone

- [x] 6.1 Prove that saving, applying and resetting a Run preset leave the app's AI settings as they are.

## 7. Messages under the fields

- [x] 7.1 Draw the note and any read or save problem as help text under the field grid, as wide as it, and cover a refused read in a browser test.
