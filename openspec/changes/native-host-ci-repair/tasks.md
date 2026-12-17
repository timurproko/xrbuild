## 1. Observer header compiles with MSVC

- [x] 1.1 Split `kDeliveredObserver` in `native/host/src/delivered_observer.h` into adjacent raw literals below 16 380 bytes each, keeping the concatenated script byte-identical
- [x] 1.2 Record the layout-only review where the prerequisite producer tracks observer edits, if it covers this header
- [x] 1.3 Build the managed host locally with MSVC 14.44 and run its host tests

## 2. Provider-session test DLL uses the neutral name

- [x] 2.1 Build the provider-session test input as `app_session_test.dll`
- [x] 2.2 Use `app_session_test.dll` in `.github/workflows/ci.yml`, `docs/hand-provider-sessions.md` and `hands-live-page.test.ts`
- [x] 2.3 Build provider-session locally and run the hand-provider worker, selection, transport and session tests
