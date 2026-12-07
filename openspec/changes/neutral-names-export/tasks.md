## 1. Host without legacy names

- [x] 1.1 Remove the `xrb_*.dll` discovery pattern and `xrb_*` export fallback from the host, and the legacy SDK test plugin.
- [x] 1.2 Remove `xrb-app.json`, `__XRB_HOST__`, `__XRB_HAND_POLICY__`, `x-xrb-mesh-*` and `xrb-icon` from the host and `host-runner.ts`.
- [x] 1.3 Force a host rebuild: the changed host sources change the host source fingerprint (an existing host asks for Rebuild, covered by native-origins tests), and re-pin the reviewed prerequisite producer.
- [x] 1.4 Remove the `xrb` style from the source-export native tests and legacy lookups from embedded plugin tests.

## 2. One strict leak gate

- [x] 2.1 Delete `HOST_COMPATIBILITY`, `DEPRECATED_ABI`, `withoutReviewedHostNames` and `deprecatedPluginName`, and the package-profile warning.
- [x] 2.2 Update gate tests so any marker in a host or plugin DLL fails Build and Export alike, and the native literal check uses the plain pattern.

## 3. Neutral hand-mesh receipt

- [x] 3.1 Rename the hand-mesh runtime receipt to `.app-hand-mesh-runtime.json` in the panel, payload staging and tests.

## 4. Specs and docs

- [ ] 4.1 Update README, docs and specs so they name only the neutral convention.
