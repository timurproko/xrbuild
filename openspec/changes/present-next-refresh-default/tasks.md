## 1. The host presents at the next refresh by default

- [ ] 1.1 Turn `HostArgs::presentNextRefresh` on by default, with `--present-next-refresh=off`, `=0` or `=false` turning it off, and test the parsing.
- [ ] 1.2 Choose the swap chain, the present-on-paint loop and the start line in a device-free `presentgate::Path` that `main.cpp` feeds, and test each branch.
- [ ] 1.3 Record the review of the changed host sources and move `REVIEWED_PREREQUISITE_PRODUCER`.

## 2. The panel passes the option off

- [ ] 2.1 Pass `--present-next-refresh=off` from `hostLaunchArgs` when a run's `presentNextRefresh` is false, and test it through the host runner and the run call.

## 3. The debug guide

- [ ] 3.1 Describe the default, where it applies, what PC check `present` measured and the way back in the debug guide.
