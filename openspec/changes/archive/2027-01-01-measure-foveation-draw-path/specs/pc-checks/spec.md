## ADDED Requirements

### Requirement: The headset Render check runs three Foveation lanes

Check 14, `render`, SHALL run three Foveation lanes, each starting at Foveation 0 and changing to 1 while running: Anti-aliasing Auto, Anti-aliasing Off, and Anti-aliasing On with the test-only no-depth marker. It SHALL log the draw path, layer depth and multisample extension the page reports.

#### Scenario: The marker lane
- **WHEN** the Anti-aliasing On lane runs
- **THEN** the page carries the no-depth marker for that lane only and the disposable copy is restored afterwards

### Requirement: The headset Render check traces the Quest's GPU during each Foveation hold

During each Foveation hold the Render check SHALL run Meta's `ovrgpuprofiler -t -v` over the cable, enabling detailed mode with `-e` only if a trace holds no surface and turning it off with `-d` at the end. It SHALL log the eye surface's size, MSAA, bins, ms and stages, and the number of bins with a Fov factor above 1.

#### Scenario: The profiler cannot trace the page
- **WHEN** a trace holds no eye surface
- **THEN** the lane keeps its readback lines, says no GPU trace, and the run reads incomplete, never done

### Requirement: Each Foveation lane ends with whether Foveation reached the drawing

Each lane SHALL end with one line saying whether Foveation reached the drawing (coarser bins at 1, none at 0) and the eye surface ms at 0 and 1. The check SHALL pass on that line, whether or not Foveation reached the drawing; a lane without a trace reads not judged and is a missing reading.

#### Scenario: Foveation reaches the drawing
- **WHEN** the trace at Foveation 1 has bins with a Fov factor above 1 and the trace at 0 has none
- **THEN** the lane's line says Foveation reached the drawing, with the eye ms at 0 and 1
