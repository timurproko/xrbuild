## 1. Governor logic and host wiring

- [x] 1.1 Add the pure governor (ladder, slow/headroom rules, settle, flap backoff) with tests on traces modelled on real logs.
- [x] 1.2 Wire it into the host: timing requested from every input while on, `SetWindowlessFrameRate` from the main loop, a log line per change, `--frame-governor` and the config key.
- [x] 1.3 Add the page rate limit and governor line to the Session topic.

## 2. Acceptance

- [ ] 2.1 Run the bench rtx5060 profile with Ascendis (tracking at least 55 Hz in 95% of seconds, no publication gap over 50 ms) once the bench is available.
