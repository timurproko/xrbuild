## 1. Read the local drives on the host

- [x] 1.1 Add `Drive` and `CounterSource::drives` (`machine_topics.h`) and publish `drive<Letter>Used` and `drive<Letter>Total` from the machine sampler.
- [x] 1.2 Read the fixed drives in `machine_drives_win.cpp`, skipping substituted and unreadable drives without the system's no-disk dialog, and use it in the Windows counters.
- [x] 1.3 Cover the sample and the reader against the system drive in host-tests.

## 2. Show the drives on the Machine card

- [x] 2.1 Add a neutral meter per drive under VRAM in `cards.mjs`, outside the history, kept with `--` across the remount when the app stops.
- [x] 2.2 Cover the rows in the debug module tests and describe them in `docs/debug.md` and the extension guide.
