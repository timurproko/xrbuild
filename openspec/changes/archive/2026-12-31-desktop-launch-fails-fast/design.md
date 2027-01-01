## Decisions

- Running starts at the host's first `@status` line because the host prints it from its main loop, which also serves install
  prompts, so a quiet host is a stuck host. The limit is 60 s.
- The host's exit before that line is the launch's failure; the same exit after it is an ordinary end of a run. One reason
  function turns the exit code and the host's own lines into the words a person reads.
- A page load error after the first status line, within 15 s, still ends the run: the main page is requested after the main
  loop starts, so its error usually comes after the first status line.
- Windows answers the first `ShowWindow` call of a process started with a hidden window with that hidden state. A window
  created visible has used it up at creation; a window held until its monitor is checked has not. The host calls `ShowWindow`
  again when the window is still not visible after showing it.
