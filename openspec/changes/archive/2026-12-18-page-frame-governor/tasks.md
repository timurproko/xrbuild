## 1. Governor logic and host wiring

- [x] 1.1 Add the pure governor (ladder, slow/headroom rules, settle, flap backoff) with tests on traces modelled on real logs.
- [x] 1.2 Wire it into the host: timing requested from every input while on, `SetWindowlessFrameRate` from the main loop, a log line per change, `--frame-governor` and the config key.
- [x] 1.3 Add the page rate limit and governor line to the Session topic.

## 2. Acceptance

- [ ] 2.1 Calibrated RTX 5060 comparison: the bench rtx5060 profile with the governor on and with it off (tracking at least 55 Hz in 95% of seconds, no publication gap over 50 ms). Owned by the benchmark task, which supplies the governor-off control; it needs the portable tracker to publish inference timing.
