## 1. Implementation

- [x] 1.1 Take one launch lock at the door of Browser, Desktop and Headset Play and answer a second press at once without starting anything
- [x] 1.2 Let Stop end a launch at admission, the job queue, the Dev server wait and the window or host wait
- [x] 1.3 Write one log line per failed launch with app, platform, step, step times and evidence
- [x] 1.4 Release the lock in one place and remove the separate preparing flags and checks it replaces
- [x] 1.5 Ignore a second Play press in the page from the first and stay silent for a refused or stopped launch
- [x] 1.6 Cover double press, Stop at each step, failure line and re-press through the real server and page, each case in the existing fixtures: Stop's reply naming the runner, browser profile and mesh failures together; two ordinary Stops, and an ordinary and an owned Stop, sharing one held runner shutdown and its failure; the mixed Stop whose shared shutdown failed while the cancelled Play was in a plugin scan that ended at its deadline, answering only after that scan and writing no failure line for the stopped Play; a Stop waiting only for its own cancelled Play's scan; unrouted or malformed launch paths that neither refuse nor cancel a waiting Play; Jobs Cancel on a running launch stopping its reserved runner once; a repeated press held at dispatch being refused once its queued launch ended; Stop during the Browser build a queued launch runs; and, in Chrome on Browser and Desktop, a double click, the second click landing on Stop, Stop with the old reply still pending followed by Play, and a press refused at once while a launch is in admission followed by Stop and Play
- [ ] 1.7 Live plan: Stop sent before admission, while the press is still in the background wait or reading its body, and from Jobs Cancel, each leaves nothing running and Play works at once
- [ ] 1.8 Live plan: a real second click across the Play-to-Stop change on Browser and Desktop, an immediate refusal and Play again, and Play again (by Stop through the route) while the old reply is pending
- [ ] 1.9 Live plan: Stop returns only after the Dev server tree, the host or browser child and the browser profile cleanup have exited, observed by process id, and fails naming a survivor; Stop during a plugin update answers after the scan ended
- [ ] 1.10 Live plan: a failed launch's one line names the prerequisite or build step with the job output, and a Browser that exits early carries its exit code, lifetime, elevation and last error lines
- [ ] 1.12 Live plan: Jobs Cancel of a launch job whose runner was reserved stops that runner once, and a Stop over HTTP while a Play is in the plugin scan before its door answers only after the scan
- [ ] 1.13 Live plan: a held old HTTP reply across Stop and Play again, and an immediate refusal followed by Play, in Chrome on Browser and Desktop

## 2. Not proven by this change

- Whether a window flashes on screen after an early Stop on Desktop, and the exact exit time of the host when Stop comes before its first window, are not proven. The real-host tests in `host-launch-native.fixture.ts` show that Run reaches the first status line and that Stop leaves no host process; they do not order the host's window events against Stop or measure that exit.
