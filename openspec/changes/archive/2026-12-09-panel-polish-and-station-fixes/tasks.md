## 1. Development preparation

- [x] 1.1 Install native libraries in fresh worktrees and surface the real preparation error
- [x] 1.2 Show the failure in a closable progress dialog with a copyable log, and let the failed card reopen it

## 2. Design gallery and job log

- [x] 2.1 Add the Dialogs case with the loading card and remove the Install dependencies Progress group
- [x] 2.2 Give an open job log the same spacing below as at its sides

## 3. Project list

- [x] 3.1 Keep the project list hidden until projects load, retry while the panel is unavailable, and explain a failure with Retry

## 4. Plugin changes and Run

- [x] 4.1 Show a delayed spinner at the right of a plugin's settings heading while its change applies, on both settings pages
- [x] 4.2 Save plugin settings on the Plugins page without a status label
- [x] 4.3 Make Run and preview wait for a plugin services update before synchronizing

## 5. Run version

- [x] 5.1 Write the selected packager's package version into the run configuration

## 6. UI Kit buttons

- [x] 6.1 Raise Button caps to 17 mm and update the base-plane, controls and cursor-depth tests

## 7. Status bar More menu

- [x] 7.1 Add the More menu with vertical dots at the left of the status bar holding Rebuild all
- [x] 7.2 Remove Rebuild all from the header menu while keeping its maintenance link

## 8. Publish feedback

- [x] 8.1 Disable Publish and Update with a Preparing spinner the moment they are clicked
- [x] 8.2 Keep the Publish name while the publisher is checked, with Checking on the spinner

## 9. Package gate message

- [x] 9.1 Say to rename or remove the file when the build-tool marker is in a shipped file's name

## 10. Plugins off by default

- [x] 10.1 Accept `enabledByDefault` in plugin manifests and an `enabled` preference list, with one enabled rule
- [x] 10.2 Make Azure start disabled and its publisher follow the plugin switch without a setting of its own
