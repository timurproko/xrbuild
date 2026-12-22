## 1. One PC checks script with selectable checks and logs beside it

- [x] 1.1 Add `tools/pc-checks/pc-checks.cmd`, which finds Node.js and runs `pc-checks.mjs`, and keep it with CRLF line ends.
- [x] 1.2 Offer the hands, delay, sync and record checks from a menu, by name or by number, with their options.
- [x] 1.3 Find or open the control panel, pick the app it is running or ran last, and run each check through the panel API.
- [x] 1.4 Write one log per run beside the script, with exports and recordings under the same name, and ignore them in Git.
- [x] 1.5 Record the cameras with the workspace's `bench:hands record`, prompting still, slow and fast hand moves.
- [x] 1.6 Test check selection, refusals, the log path and Git ignore rule, the recording prompts and a stopped run's log.
- [x] 1.7 Add `docs/pc-checks.md` with the steps for the person at the PC and for agents, and link it from the README and the debug guide.
