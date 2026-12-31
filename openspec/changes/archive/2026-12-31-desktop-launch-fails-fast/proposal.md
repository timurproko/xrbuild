## Why

On Desktop, Play reported the app as running as soon as the host process existed. A host that exited at once was answered with
success and the run bar returned to Play with no message, and a host that never reported read Launching for ever. Play should
end in a running app or in one true reason.

## What Changes

- A Desktop run is running from the host's first status line. Until then the launch waits for that line, the host's exit, Stop
  or a time limit.
- A host that ends first fails the launch at once with its own reason: its `[host] ERROR` line, another host running (code 3,
  always, with Stop offered for each other host), app storage (code 4), a crash code, or a program that could not start.
- A host that prints no status line within the limit is closed, and the launch says so.
- A main page that cannot load ends the launch with that reason instead of leaving a black window.
- Stopping another host that blocks a launch asks it to close first and ends it by force after 20 s, like the panel's own host.
- The host shows its window even when the panel started it with a hidden window and the window was held until its monitor was
  checked.

## Impact

Affects the control panel's host runner and the native host's window presenter. Stand-in hosts in tests print a status line.
