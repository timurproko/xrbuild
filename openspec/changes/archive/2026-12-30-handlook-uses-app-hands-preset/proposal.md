## Why

The Hand appearance test (`handlook`) looked up workspace Hands presets named exactly Meta OS, Skeleton and Off. Nothing creates presets with those names and the runtime has no Meta OS hand model, so on a normal workspace the test stopped at its first step and could not be run.

## What changes

- Replace the six style parts with two: the Hands preset in VR and in MR.
- Launch the disposable copy with Hands as its only input and the mode, naming no preset, so it uses the preset the app's Headset Hands tab shows: the app's choice, else the first listed preset, else the base default. Log that preset's name.
- Before each mode, ask the wearer to look at the Quest's own hands in the system menu, then ask how the app's fingers and wrist edge look next to them, and keep the left and right touch prompts.
- Drop the style field from the shareable reading and update the prerequisites line and documentation.

## Impact

The `handlook` check's parts and runner, the Debug Tests prerequisites line for it, the shareable reading's allow-list, its documentation row and the PC checks specification. No Hands presets or hand models are added.
