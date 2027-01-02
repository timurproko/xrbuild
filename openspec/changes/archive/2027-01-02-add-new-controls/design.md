# Design

- The ring is a `HighlightRing` owned lazily by `Control`. It fits the union of the control's own meshes (title, status and content marked outside the body are skipped), animates itself while rendering and is disposed with the control. TextField's own ring code moved into it.
- Title-above is a layout switch on `Control`: the title is left-aligned and the status right-aligned above the body instead of centred below it.
- Tiles use the `fieldWell` role and chips use flat marks so every theme draws them without a new role; the Accent theme's capsule roles would have made tiles pill-shaped.
- A step bar is exposed to voice as one button per step, enabled only for reached steps other than the current one, so unreached steps are refused as disabled.
- `ControlRange` gains `nudge`, the default move for "up"/"down" without an amount (1 for the stepper).
