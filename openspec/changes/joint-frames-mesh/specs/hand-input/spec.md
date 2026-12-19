## ADDED Requirements

### Requirement: Joint frames follow the shown joints

The ingress SHALL expose the post-filter layer's newest 21 joint rotations for a hand, refreshed at capture and at every shown sample, and SHALL expose none while the layer is off, latched or leaves that hand as measured (unknown side or unmeasured palm); any other unsolved joint carries the palm frame, and a straight finger's knuckle frame matches the wrist frame on both hands.

#### Scenario: Shown sample
- **WHEN** the layer returns rotations for a shown sample
- **THEN** the ingress exposes those rotations, not the previous capture's

#### Scenario: Layer off or hand left as measured
- **WHEN** the layer is removed, latched off, or leaves a hand as measured (unknown side or unmeasured palm)
- **THEN** the ingress exposes no rotations for that hand, and the `Hand` an app reads is unchanged
