## ADDED Requirements

### Requirement: Optional joint frames for mesh processors

A v2 mesh processor MAY declare the capability `joint-frames-v1` to receive, per hand, 21 unit quaternions in the keypoints' space whenever the final output of the hands layer chain has them, whichever layer supplied them, and never by naming a layer. A gateway SHALL answer it only to a consumer that offered it and relay it only to a processor that declared it; every other pairing SHALL receive exactly the frames it received before.

#### Scenario: Declaring processor behind an offering consumer
- **WHEN** a processor declares `joint-frames-v1`, the consumer offers it and the layer chain's final output has frames
- **THEN** each hand of a frame carries `jointFrames` with 21 finite unit quaternions beside its keypoints

#### Scenario: Older consumer or undeclaring processor
- **WHEN** the consumer does not offer the capability or the processor does not declare it
- **THEN** the negotiation answer omits it and no frame relayed to the processor carries `jointFrames`

#### Scenario: No layer supplies frames, or hand left as measured
- **WHEN** no layer supplies frames, the supplying layer is latched off, or the chain left a hand as measured (unknown side or unmeasured palm)
- **THEN** that hand's frame carries no `jointFrames`, no identity quaternions are invented, and a declaring processor still fits the hand from keypoints without a fallback

#### Scenario: Malformed joint frames
- **WHEN** a frame carries a field that is not 21 finite unit quaternions
- **THEN** the native packaged gateway rejects the whole frame as malformed and the processor never receives it

#### Scenario: Unknown or surplus native manifest capability
- **WHEN** a packaged manifest lists a capability name the host does not know, or more than four names
- **THEN** the host refuses the manifest before starting a processor
