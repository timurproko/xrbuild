## Context

A held mesh fit is drawn for 33-50 ms after the skeleton it was made from. The runtime moves it with the palm only (`hand-mesh-motion.ts`), so fingers keep their old bend.

## Decisions

- Re-pose in the core, from the final skeleton and the mesh vertices only. Plugins send nothing new and the drawing ties to no hands layer.
- Weights per vertex come from distance to the 16 segments of the fit's skeleton (palm plus three per finger), nearest three, `exp(-(d - dmin) / 4 mm)`, built once per fit.
- Each frame builds one transform per segment; vertices are blended on the CPU and expressed in the palm frame, so the mesh matrix, residual gate and retention are unchanged.
- With the palm anchor held (unsafe palm joints), the fit is drawn rigidly as before, because finger directions cannot be measured safely.
