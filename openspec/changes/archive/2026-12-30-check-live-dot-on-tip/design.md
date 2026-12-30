## Context

The page reports a controller diagnostic about once a second during a headset run with the `app-input-diagnostics` tag. Its last field is the dot's distance from its ray in the scene, which reads 0 mm even when the dot is drawn through a view without the headset rig, because the dot's scene position is still right.

## Decisions

- The drawn gap is measured after the dot is drawn, from the beam's tip and the dot's centre through the model-view matrices the renderer used. The beam is drawn just before the dot with the same eye camera, so both are in that eye's view space, which is in metres in a headset.
- The gap is a new last field of the diagnostic. The panel and the report accept a diagnostic without it, so a page from an older runtime still reads.
- With no controller ray, the diagnostic reads the first hand ray, so the hand ray question has its own reading. The model load state still comes only from a controller.
- A healthy dot is drawn 1 mm in front of the hit its beam ends at. The log marks a gap above 5 mm, the default dot's radius, as wrong.
- The lean of about 30 cm moves the head away from where the session started; there a dot drawn without the rig falls behind the eye and would read as No dot.

## Risks

Only the wearer can see where the dot is on a real Quest. Unit tests prove the measurement against stand-in eye cameras set the way the renderer's XR manager sets them, the questions, the log and the report, not what the headset draws.
