# Tasks

## 1. Remove the name from builds

- [x] 1.1 Pass each plugin's host settings under the configuration key `host` in the host and the provider session.
- [x] 1.2 Tag the plugin SDK header's structs `App*` behind their `Xrb*` typedefs, and confirm with a probe library that its type descriptors no longer carry the name.
- [x] 1.3 Make the runtime read and write only the `app-` launch names, and keep the earlier names at the panel's launch boundary.
- [x] 1.4 Record the reviewed prerequisite producer inputs for the changed host, provider session and header.

## 2. Catch the name in packages

- [x] 2.1 Extend the package and source check's marker rule to the short name's name forms, and measure it on real vendor libraries and installed packages.
- [x] 2.2 Scan each ZIP the public build CI job produces, and plant the short name as a library export and as a JSON key in its negative fixtures.
- [x] 2.3 Update `docs/confidentiality.md`, `docs/ci-build-gates.md`, `docs/hand-provider-sessions.md` and the runtime README.

## 3. Prove it on CI

- [ ] 3.1 CI required passes on the pushed head.
