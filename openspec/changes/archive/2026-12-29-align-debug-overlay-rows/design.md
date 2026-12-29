## Context

The runtime mounts the same card library inside each output eye. The overlay renderer determines a block width from the eye width and display scale, then aligns a sheet that can contain multiple rows. The sheet's grid starts each row at the first track regardless of the selected alignment.

## Goals / Non-Goals

- Honor horizontal Position independently for each row in the running 2D and 3D overlay.
- Keep packaging, settings normalization, the toolbar, the editable Debug board, and the Apps page unchanged.

## Decisions

- Use wrapping, horizontally justified rows in the runtime overlay only. Set non-growing card widths from the current block calculation and include the existing gap in a two-block card. This keeps placement responsive without measuring, moving, or remounting individual cards. Aligning the sheet alone cannot position a partial row when a full row already spans the eye.
- Keep the existing vertical sheet placement and height allowance. Left and Right align the occupied row to its respective edge; Center centers the occupied row. Keep the existing one-block clamp when the eye fits only one column.
- Use the actual browser overlay and toolbar to read card rectangles. A preset with four cards on the first row and one on the second exposes the regression without live device readings. Include mixed card widths and a narrow eye to exercise wrapping rather than an implementation detail.

## Risks / Trade-offs

- Fractional block widths at some output sizes could change where a row wraps. Check a full row remains intact, including a mixed one- and two-block row.
- The shared card library is also used outside the overlay. Keep row alignment scoped to the runtime sheet so those grids retain their sizing and stretching rules.

## Migration Plan

No settings migration is needed. A revert restores the old overlay layout without modifying saved presets.
