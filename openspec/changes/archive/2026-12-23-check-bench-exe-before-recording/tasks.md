## 1. Check for the tracker's bench exe before recording

- [x] 1.1 Look for `input-tracker-bench.exe` where `bench:hands record` looks for it, and stop with Update, then Rebuild, when it is missing.
- [x] 1.2 Check it in the turn check's preflight, logging the file found, and in the record check before it records.
- [x] 1.3 Make the stand-in `bench:hands record` refuse without the exe, and test both checks without it and with `XRB_TRACKER_BENCH_EXE`.
- [x] 1.4 Say in `docs/pc-checks.md` what the record and turn checks need.
