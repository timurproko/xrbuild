## Decisions

- A press is noted at the panel's first dispatch, before any background wait, so a second press is refused there and Stop cancels presses still on their way. The lock is the launch object itself, taken by the route before its body is read; the "being prepared" activity that other panel work reads is held by the same object from the prepare step and released with it. One place releases both.
- Stop marks the launch stopped, ends what the launch queued (a job, a build) and waits until the launch's own work has ended; the lock is then kept until the run's shutdown (including the Dev server tree, as far as the polling tracker can observe it) ends. A build the launch did not start is never cancelled by Stop. Long waits of the launch race against that mark; each step that starts a process checks it first, and the host runner treats it like a cancelled start.
- The one exception is the same Play repeated while its launch waits in the job queue: it attaches to that still-queued job after a Stop-aware body read, and any other overlap is refused, never started as a new Play.
- A second press is a 409 carrying the reason `launch-in-progress`, and a stopped launch is a 409 with `launch-stopped`; the page stays silent for both. Other refusals still show their dialog.
- The failure line is written by the owner of the launch when it fails, once, and not for a stopped launch.
- The page sets its own press flag before the first await of a press, because the run state that greys Play is written only after the platform save and the settings read.
- Dev server processes are still followed by the polling tracker in the host runner, with the limits named in tasks.md section 2; replacing it with the standalone launcher's job is a separate change.
