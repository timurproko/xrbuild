## Context

The panel finds the program to start for a Browser launch from the TCP connection that asked for it. Play comes from the panel page, so that connection belongs to the person's browser. A Debug test runs inside the panel's process and asks for its launches over its own loopback connections, so the same lookup finds the panel's own runtime.

## Decisions

- Read the asking program once, from the Debug Tests Start request, while its connection is still open, and keep it with the test's capture lease. Launches the test asks for use that program. Other requests keep the connection lookup.
- Start only a program whose folder holds a browser engine: Gecko's `xul.dll` beside the program, or Chromium's `resources.pak` beside it or in a folder named for its version. Anything else is refused with its file name, so a wrong lookup can never start an arbitrary program.
- Keep the launch sequence as it is; only the requester the launch receives changes.
