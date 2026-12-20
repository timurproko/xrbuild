## Context

Display keeps its choices as one list per browser (`xrb.hands.display`): `skeleton` is the final skeleton, which also sets app drawing, `mesh` the hand mesh, `raw` the provider's skeleton and `axes` Joint axes, both viewer-only. With two skeleton layers on, only the last one had a row. The corrected skeleton was tinted one colour, `xrb.hands.correctiveColor`, yellow by default, edited from a Color row in each skeleton card.

## Decisions

- Joint axes keeps its `axes` entry in the Display list, so a person's earlier choice carries over. Only its checkbox moves: the Constraints card draws a Show row with it when the page asks for it (`jointAxes`), which only the Hands page does, because the Apps dialog has no preview. While Constraints is not the last enabled layer the checkbox stays in the card, disabled, keeping its state, with a tooltip saying when it applies.
- A new `layer` entry shows the first layer's own skeleton while both layers run. It is off by default and viewer-only, like `raw`. The ingress gives it through `layerSample(samplePageMs)`: with Smoothing first, the hands Smoothing gave for the same display moment before Constraints finished them; with Constraints first, its joints of each capture through a separate viewer-only SDK filter, as the correction-Off comparison does. It is empty otherwise and never feeds input, gestures, meshes or apps.
- Colours are kept per place under `xrb.hands.layerColor.<smoothing|constraints>` with the defaults `LAYER_COLORS` in `hands-layer-slots.js`: orange `#fb923c` and violet `#c084fc`, apart from each other and from the preset's blue skeleton. The view tints the final skeleton with the last layer's colour and the first layer's skeleton with its own. The Hands page and the Apps dialog read the same keys.
- The swatch is one element added to the header before the switch, so the header markup otherwise stays as it was; narrow layouts already order the switch after it.

## Risks

A person who picked a corrected-skeleton colour before sees the new default colours once. The first layer's row costs one extra SDK filter only while it is on and Constraints runs first.
