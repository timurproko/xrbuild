## Context

three.js 0.188 draws into the projection layer directly, or multisampled through WEBGL_multisampled_render_to_texture, only
when the layer ignores depth values and the extension exists; otherwise it draws into its own 4-sample buffer and blits.

## Decisions

- The draw path is derived in the layer binding from the same three inputs three.js uses (target samples, the layer's
  ignoreDepthValues, the extension), so the readback and the drawing cannot disagree.
- The marker shadows `createProjectionLayer` while the layer is made, in the same place the layer is made again for a new
  Render scale, so it holds through the live remake.
- The profiler runs `ovrgpuprofiler -t -v` once per Foveation step after its readback. Detailed mode (`-e`) is enabled only
  when a trace holds no surface, and turned off (`-d`) at the end. The trace format is Meta's documented one; a trace with no
  eye surface leaves the lane "not judged" and a missing reading, so the run reads incomplete rather than failed or done.
- A lane that Foveation did not reach is a finding, not a failure: the check passes on producing the lane line.

## Risks

The Quest Browser may not be traceable by ovrgpuprofiler; the lanes then report the readback and "no trace".
