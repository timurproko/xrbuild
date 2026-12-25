## Context

The panel runs an app natively only when its Run platform is Desktop; a Headset or Browser platform is refused at admission. The platform is the app's active Run slot, which the panel saves over a revision (`PUT /api/projects/<id>/active-run-slot`) and which every Run settings view reports with its `slotRevision`. The PC checks script read the platform and stopped with a message asking the person to switch it, then opened Explorer with the log selected, in front of its window.

## Decisions

- **Switch the slot, not the run.** The run route takes no platform. Saving Desktop as the slot is what the person would do by hand, so the run uses the app's own Desktop settings, and the panel page follows the change at once. A per-run platform in the panel would change admission for every caller; the check does not need it.
- **Put back over the check's own revision.** The check saves the original platform over the revision its switch returned. A refusal for a changed revision means someone chose a platform in the panel during the check, and that choice stays. Any other failure leaves a line at the end of the window naming the platform to set.
- **Once per check.** A check that starts the app more than once switches on the first start and puts back after its last close.
- **Interrupts.** Ctrl+C, Ctrl+Break and closing the window put the platform back before the script ends. Windows ends the process about 10 s after the window closes, so the panel gets 5 s, and the window is not written to before the save.
- **Explorer after Enter on a stop.** Explorer always opens in front of the console window. After a stop the window ends with the reason and the log's path and waits for Enter before opening Explorer; a finished check opens it at once, as its window has nothing more to say. Unattended runs open nothing, as before.

## Risks / Trade-offs

- An app with no saved slot had its platform from its manifest; after the check its slot is saved with that same platform, so a later manifest change no longer moves it.
- A process killed outright (Task Manager, power loss) cannot put the platform back; the app then stays on Desktop.
- A finished check whose put-back failed opens Explorer at once; the line naming the platform to set stays in the window behind it and in the log.
