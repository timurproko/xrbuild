## Context

`native/host/src/main.cpp` sets `CefString(&cs.locale) = "en-US"`, so the packaged host only ever loads
`locales/en-US.pak` and, for gendered strings, its `_FEMININE`, `_MASCULINE` and `_NEUTER` variants. The other locale files
are never read but are staged, inventoried and installed.

## Decisions

- **Filter in the host inventory.** `hostContent` keeps `locales/<HOST_LOCALE>.pak` and `locales/<HOST_LOCALE>_<VARIANT>.pak`
  only. One constant names the locale, and a test reads `main.cpp` to keep them equal.
- **No hard requirement on the locale file.** A host runtime without locales still stages, as before; many test fixtures
  build such runtimes, and a missing `en-US.pak` would mean a broken browser runtime rather than a packaging choice.
- **No agent change.** The agent's linking is not changed; packages simply stop carrying the repeated placeholder files.

## Risks / Trade-offs

- Changing the host locale later means changing the constant with it; the test fails until both agree.
- Stations already at the link limit still need their old versions removed once, on the agent's side.
