## 1. Host without legacy names

- [ ] 1.1 Remove the `xrb_*.dll` discovery pattern and `xrb_*` export fallback from the host, and the legacy SDK test plugin.
- [ ] 1.2 Remove `xrb-app.json`, `__XRB_HOST__`, `__XRB_HAND_POLICY__`, `x-xrb-mesh-*` and `xrb-icon` from the host, `host-runner.ts` and docs.
- [ ] 1.3 Bump the host runtime version so an existing host asks for Rebuild, with a test.
- [ ] 1.4 Remove the `xrb` style from the source-export native tests and legacy lookups from embedded plugin tests.

## 2. One strict leak gate

- [ ] 2.1 Delete `HOST_COMPATIBILITY`, `DEPRECATED_ABI`, `withoutReviewedHostNames` and `deprecatedPluginName`, and the package-profile warning.
- [ ] 2.2 Update gate tests so any marker in a host or plugin DLL fails Build and Export alike, and the native literal check uses the plain pattern.

## 3. Neutral hand-mesh receipt

- [ ] 3.1 Rename the hand-mesh runtime receipt to `.app-hand-mesh-runtime.json` in the panel, payload staging and tests.

## 4. Specs and docs

- [ ] 4.1 Update README, docs and specs so they name only the neutral convention.
