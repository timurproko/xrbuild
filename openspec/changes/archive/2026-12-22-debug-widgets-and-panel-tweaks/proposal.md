## Why

The running app's debug overlay faded its toolbar with Opacity, while the toolbar should stay solid and only the widgets fade. A Camera widget with no stream kept a solid black image area at any Opacity. At Opacity 0 some widget text stayed grey or dimmed: the Camera widget's stream labels and no-stream note, the FPS widget's Render, fps and Tracking, fps labels, and every widget still waiting for readings.

The FPS widget set its other readings smaller than the Session widget's rows, side by side with labels under their values. With no app running, the widgets and the Apps and Hands header badges showed a single dash for each number. The dot that marks Custom preset values was blue in the Apps Settings header but grey on the Hands and Debug pages. While the panel reloaded, the status bar drew its Reloading... spinner and text a few pixels right of the Update dot and label they replace. Before a run, the Hands section's in-use chip showed a backend select's stored value, "tensorrt" or "cuda", while the setting's options spell the names "TensorRT" and "CUDA".

## What Changes

- Opacity sets only the widget cards' background and outline, and a Camera widget's empty image area; the toolbar stays solid.
- At Opacity 0 every widget text is white and shown in full, the Camera widget's and a waiting widget's included.
- The FPS widget lists its average, 1% low, frame time, render time and hand latency as rows like the Session widget's, at the same text size.
- Every number a widget does not have reads --, and so do the header badges while nothing runs.
- The Custom dot on every presets icon uses the accent blue.
- The status bar's Reloading... spinner is centered where the Update dot was, and its text starts where the Update label did.
- Before a run, the Hands chip shows a selected value in its option label's spelling when the label, less a trailing note in parentheses, differs from the value only in case.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Opacity covers the widgets, not the toolbar, and leaves no widget text grey or dimmed at 0. FPS readings are rows at the Session widget's size. Missing numbers read --.
- `control-panel`: Header badges read -- while nothing runs. Presets icons mark Custom values with the same accent dot on every page. Reloading... takes the maintenance item's place in the status bar. The Hands chip spells a selected backend as its option does.
- `hands-module`: Stalled tracking fps reads --.

## Impact

People notice the solid toolbar, the see-through Camera image area, white text at Opacity 0, the taller FPS widget with its readings in rows, -- for missing numbers, the blue Custom dot on the Hands and Debug pages, Reloading... in the Update item's place, and TensorRT or CUDA on the Hands chip before a run. Saved presets, settings and packages are unchanged.
