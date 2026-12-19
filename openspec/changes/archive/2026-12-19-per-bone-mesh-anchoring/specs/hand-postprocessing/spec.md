## MODIFIED Requirements

### Requirement: Current-pose mesh compensation
Between processor results standard mesh drawing SHALL place the last validated surface at the current final sampled skeleton every render frame: the palm from current wrist translation and available stable orientation, and, while that orientation is current, each finger and thumb bone from its own motion since the fit's skeleton. Source geometry and skeleton input SHALL remain unchanged, compensation SHALL not accumulate across frames, and fit age SHALL remain distinct from current placement.

#### Scenario: Translation and rotation between replies
- **WHEN** the hand translates and rotates through several renders before another result arrives
- **THEN** the mesh follows the current wrist using the original associated pose, without cumulative drift or a mesh-derived interaction pose

#### Scenario: Fingers bend between replies
- **WHEN** a finger bends or straightens after the fit was made and before the next result arrives
- **THEN** the surface near that finger follows its current bones instead of keeping the fitted bend, while the palm placement and the residual gate stay as before

#### Scenario: Weights from surface and skeleton only
- **WHEN** a plugin sends a surface with or without its own skin data
- **THEN** drawing derives vertex weights from the surface and the final skeleton alone, ties to no hands layer, and recomputes normals from the deformed surface

#### Scenario: Same source in Hands and managed app
- **WHEN** both consumers process equivalent final poses, profile generations and delayed results
- **THEN** they use the same runtime-owned retention, compensation and lifetime policy without viewport-specific overrides

#### Scenario: Delayed motion acceptance
- **WHEN** both installed processor paths are exercised in real Hands and a managed app before and after the correction
- **THEN** reporting includes exact branch-attributed per-hand render logs, tracked post-first-fit missing-frame counts, fit age, residual, processor omissions and rendering cadence, with zero missing mesh renders while the same sampled hand stays visible and honest held-articulation limitations
