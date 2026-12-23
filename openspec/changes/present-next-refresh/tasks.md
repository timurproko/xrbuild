## 1. Present at the next refresh

- [x] 1.1 Add the `--present-next-refresh` host option and a device-free present gate; with the option on and Sync off, make the swap chain waitable, wake the loop on the frame-latency handle and CEF's work request, and present when a new paint is copied and a slot is free.
- [x] 1.2 Pass `presentNextRefresh` and `syncRender` from the panel's run call to the host for that run only.

## 2. The present check

- [x] 2.1 Add the PC check `present`: option off, then on, each with the hand timeline, printing the present call, present to sync, draw to paint, sample to sync, page fps, tracking fps and repeated refreshes, then a verdict.
- [x] 2.2 Document the option and the check in the debug guide and the PC checks guide.
