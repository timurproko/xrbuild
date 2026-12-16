# Hands module delta

## ADDED Requirements

### Requirement: Operation snapshots resolve an applicable Hands reference

An app preset SHALL reference one record in the retained Hands library, not copy its parameters. Admission SHALL resolve the applicable reference to its stable identity, library revision, applicable profile, provider and post-processing choices. Resolving or rechecking the snapshot SHALL NOT write Hands settings, choose another provider or start acquisition.

#### Scenario: Explicit reference and distinct idle editor selection
- **WHEN** an app selects one named Hands preset and the standalone editor has another selected
- **THEN** admission uses the explicit preset, never the editor's choice, and later edits to either record cannot change the accepted operation

#### Scenario: Missing explicit choice versus no choice
- **WHEN** an explicit applicable reference is deleted, or its nominated provider becomes unavailable
- **THEN** no other profile or tracker is substituted; an unset reference instead follows the normal applicable default before admission

#### Scenario: Target processing boundary
- **WHEN** a managed Preview, Headset publication or hosted delivery consumes applicable Hands settings
- **THEN** web output is skeleton-only and Headset uses its declared headset input policy; native delivery freezes only checked redistributable runtime content and preserves CPU, prerequisite, correction-omission and leak gates

#### Scenario: Existing live ownership
- **WHEN** a managed Launcher opens an authorized child, the child is launched directly later, or a separately packaged child opens offline
- **THEN** the managed child inherits the Launcher's run-bound Hands state only through existing authorization, direct Run uses the child's own settings, and the offline child uses its own embedded snapshot
