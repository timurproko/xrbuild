## 1. Keep the app card while plugin services reload

- [x] 1.1 Flag `/api/projects` and `/api/plugins` answers given while plugin services are absent
- [x] 1.2 Keep the last complete packaging, publication and plugins facts on the page, in memory and local storage, and fill them into flagged answers
- [x] 1.3 Disable Build, Publish, Activate, the Live version and Unpublish with Refreshing while services reload
- [x] 1.4 Browser test: the card keeps its tabs, platforms, Embedded, title, version and builds through a held reload and a reopened page

## 2. Keep Build and Publish drawn while a rebuild is pending

- [x] 2.1 Remove "Locked until rebuild." and draw Publish and Build with their last known values
- [x] 2.2 Disable the build and publication actions with the "available after the rebuild" tooltip until the rebuild
- [x] 2.3 Update the Design gallery example and the browser tests that read the lock

## 3. Headset Build publication notice

- [x] 3.1 Show "Publish this app before building for Headset." as a warning-tone `Item` with no Go to Publish button

## 4. Headset Run status and connection

- [x] 4.1 Show the Quest as a Disconnected or Connected `Badge` with its name in the tooltip
- [x] 4.2 Replace the Cable / Wi-Fi switch with a right-aligned WiFi checkbox in the Dev server pill style

## 5. Design section sidebar

- [x] 5.1 Show Components and Samples as two tabs, with Tokens as a section of Components
- [x] 5.2 Put search behind an icon at the right of the tab row
- [x] 5.3 Set items at their section header's left edge

## 6. Design page card

- [x] 6.1 Remove the group row above the page title
- [x] 6.2 Show Variants, Tokens and Usage as tabs of one card, leaving out a tab the page has nothing for

## 7. AI tab note and Not configured row

- [x] 7.1 Remove the sentence about calls using your own key
- [x] 7.2 With no provider ready, show one Not configured row with a small Configure button in place of the controls
- [x] 7.3 Configure opens the Plugins page with the Agents plugin selected
- [x] 7.4 Mark the AI answer given while plugin services are absent, and keep the providers the tab knew
- [x] 7.5 Browser and server tests for the row, Configure and the marked answer

## 8. Small panel tweaks

- [x] 8.1 Separate Rebuild all from the tab checkboxes in the status bar's More menu with the menu separator
- [x] 8.2 Draw no page scrollbar while the page's content is pending behind Loading
- [x] 8.3 Space the Widgets tab's group headings as the left sidebar's section headings are, from the shared spacing tokens
- [x] 8.4 Browser tests for the separator, the scrollbar and the heading space
