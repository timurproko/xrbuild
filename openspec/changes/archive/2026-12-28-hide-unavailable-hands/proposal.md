## Why

On Browser, Run's Input showed a saved Hands as "Hands (not available)", still checked, and Play then failed with an error
dialog because the chosen hand tracker does not run in a browser. Four small panel tweaks were asked for at the same time:
Restart and Rebuild in More stayed enabled while they could not run, the locked Platform tabs showed a tooltip nobody
needed, the Record button stayed in the header after Recordings was hidden, and some job names started in lowercase.

## What changes

- Run's Input lists Hands only where its tracker runs on the current platform. A saved Hands stays saved for a platform
  that runs it, and a Run started where it cannot run goes without hand input and says why once in its log.
- More disables Restart while an app runs and Rebuild while a Rebuild runs.
- The Platform tabs lock without a tooltip while an app runs or starts.
- A plugin's header run controls hide while every console tab of that plugin is unticked under Panels, so the Record
  button follows Recordings.
- Every job title starts with a capital letter.
