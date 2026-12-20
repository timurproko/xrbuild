## ADDED Requirements

### Requirement: Optional thumb rest reference for mesh processors

Within `joint-frames-v1`, a hand MAY carry a `thumbRestFrame` alongside its `jointFrames` only when the final pose supplies meaningful posed thumb frames and the side is known. The finite unit quaternion rotates the neutral thumb frame into wrist-local space. Its X is the signed hinge axis, Y points along the neutral first thumb bone, and Z is X cross Y. The frame SHALL NOT identify a supplying layer or change any keypoint.

#### Scenario: Solved thumb
- **WHEN** a hand's final pose supplies a thumb rest reference and posed frames after successful negotiation
- **THEN** the relayed hand packet carries the rest quaternion and the 21 joint frames for that pose
- **AND** applying the wrist frame after the rest quaternion yields the neutral thumb basis in keypoints space
- **AND** thumb joints 1 through 3 carry posed X hinge axes and Y bone directions, and joint 4 repeats joint 3

#### Scenario: Mirrored pose
- **WHEN** a solved hand is mirrored and solved for the opposite side
- **THEN** the rest and posed frames preserve the physical direction of positive thumb bending on both sides

#### Scenario: Unsolved or unavailable thumb
- **WHEN** the current final pose has no solved thumb frames or the source does not supply a thumb rest reference
- **THEN** the packet omits `thumbRestFrame`, including after a previous pose supplied it, and the processor retains its existing thumb fit

#### Scenario: Mixed versions and optional relay
- **WHEN** a consumer offers `thumbRestFrames: true` and a gateway answers it alongside `joint-frames-v1`
- **THEN** the consumer may send the rest reference and the gateway relays it only to a processor that declared `joint-frames-v1`
- **AND** without the offer and answer no new field is delivered to the processor and the original frame exchange continues unchanged

#### Scenario: Malformed rest reference
- **WHEN** a frame contains a `thumbRestFrame` that is not a finite unit quaternion, or its hand lacks joint frames or a known side
- **THEN** both gateways reject the frame before processing
