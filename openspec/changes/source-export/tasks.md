# Tasks

## 1. A source target writes the exported zip

- [x] 1.1 Add the source target that stages app source, vendored runtime, lockfile and native payloads in the exported layout and writes a zip.
- [x] 1.2 Cover the layout on a fixture app with and without native plugins.

## 2. Root start scripts run the export anywhere

- [x] 2.1 Generate `start.cmd` and `start.sh` and a neutral README.
- [x] 2.2 Cover the browser and native paths of `start.cmd` with a script test.

## 3. Staged native files use neutral names

- [ ] 3.1 Accept a neutral plugin file prefix and entry point in host discovery.
- [ ] 3.2 Stage the host and plugins under neutral names and refuse any remaining marker.

## 4. A gear menu in the project header offers Export and Open JSON

- [ ] 4.1 Replace the `{}` icon with a gear menu using the anchored menu pattern.
- [ ] 4.2 Run Export as a job that opens the output folder; cover the menu in a browser test.
