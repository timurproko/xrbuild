## 1. A publish always ends visibly in its job dialog

- [x] 1.1 End every publish in its job dialog with the live version and address, or the reason and Retry
- [x] 1.2 Browser test for failure, Retry and the published result

## 2. Localhost publishes over loopback http and serves again after a restart

- [x] 2.1 Publish to Localhost over loopback http when no certificate is present
- [x] 2.2 Serve the recorded live version again after a panel restart, or report why it cannot in a calm note
- [x] 2.3 Plugin and browser tests for a fresh workspace, a restart and a publisher switch

## 3. Release actions use the current release list

- [x] 3.1 Decide Publish, Activate and Delete on a freshly read project; drop a deleted release at once
- [x] 3.2 Report a refused Activate, Delete or Unpublish in a toast for that attempt only
- [x] 3.3 Browser tests for the release round, a refused Delete and Next version

## 4. Busy actions keep their label with one spinner after the row

- [x] 4.1 Add the shared busyAfter spinner and the busy cursor to the design system and gallery
- [x] 4.2 Use it for Publish, Update, Unpublish, Activate, Delete, Build, Setup and Checking…
- [x] 4.3 Keep the version field spinners through redraws

## 5. The host Rebuild receipt survives a held read

- [x] 5.1 Retry a briefly held rename of the host Rebuild receipt and re-pin the producer

## 6. A disabled switch keeps the default cursor

- [x] 6.1 Give disabled switches the default cursor and check it in the gallery test

## 7. The default app icon has a transparent background

- [x] 7.1 Render the default icon as RGBA with a soft edge, keeping the host .ico tile byte-identical
- [x] 7.2 Image test for transparency across colours and shapes

## 8. App card tags read Live as shared chips centred in the card

- [x] 8.1 Name publication work quietly on the card, never as a running app
- [x] 8.2 Read Live and capitalised activity labels, use the shared chip and centre it in every card state
- [x] 8.3 Browser test for style and centring in normal, hovered and selected cards

## 9. Settings has no Hands section where the platform cannot run hands

- [x] 9.1 Hide the Hands section on a platform mismatch, falling back to the first remaining tab
- [x] 9.2 Browser test for Browser, Desktop, Station and Headset on Run, Publish and Build

## 10. The first tools check shows only the busy Checking… button

- [x] 10.1 Drop the hint line under the first Checking… button on Build and Publish
- [x] 10.2 Update the Setup re-check browser test

## 11. The status bar shows Rebuild before Restart

- [x] 11.1 Show Rebuild instead of the browser-assets Restart while a rebuild is needed, Restart once it is done
- [x] 11.2 Unit and browser tests with both pending

## 12. A tab locked until rebuild shows the Settings sections it shows unlocked

- [x] 12.1 Keep a locked Build selected without changing the app's platform or Build's saved choice
- [x] 12.2 Draw a locked Build's Settings from its saved platform, Desktop when none
- [x] 12.3 Browser test comparing locked and unlocked sections per tab, and the open section across tabs

## 13. The Publish tab lists where the app is live

- [x] 13.1 Remove the published address and its menu from the project header on every tab
- [x] 13.2 List every live publisher on Publish in the Builds list's look, with version, age, address and served state
- [x] 13.3 Lay a Live row out on one line in the Builds row's style: its address, version and age; the edge bar for its state
- [x] 13.4 Unpublish from a Live row's delete button, for that row's publisher, in place of the form's Unpublish
- [x] 13.5 Make the action row Publish or Activate alone, with Open… and Delete in a version's context menu
- [x] 13.6 End questions and the publish message with the address and no full stop after it
- [x] 13.7 Source, server and browser tests for the list, its empty state, a not-served row, the header, its look, the row Unpublish, the version menu and addresses
