## 1. Runtime reports the page's version

- [x] 1.1 `getAppVersion()` in `packages/runtime/src/host.ts`, exported from `index.ts`, documented in the runtime README
- [x] 1.2 Runtime tests: plain page with and without a valid stamp, hosted page ignores the stamp, `getHostInfo()` stays null

## 2. Publication stamps the release version

- [ ] 2.1 Stamp helper replaces any `app-version` meta in `index.html`; the panel stamps the staged publication copy with the release version
- [ ] 2.2 Panel test through the bundled local-test publisher on a free port: publish 0.1.0 and 0.1.1, activate 0.1.0; each served page reports its own version, a legacy publish none
- [ ] 2.3 `docs/publisher-plugins.md` states that a versioned publish receives the version in the page
