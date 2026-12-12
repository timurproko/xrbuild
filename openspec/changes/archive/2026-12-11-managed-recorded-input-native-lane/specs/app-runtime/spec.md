## ADDED Requirements

### Requirement: Native recorded-input consumer bridge
The runtime SHALL bind normalized recorded-input transactions to its actual serialized consumer through the current native document bridge. Cancellation and controls SHALL run independently of rendering, with generation checks before effects. The bridge SHALL register only actual implemented kind/schema/mode sinks and SHALL NOT infer replay support from codecs or ordinary host metadata.

#### Scenario: A paused renderer receives control
- **WHEN** frame rendering is paused and an authorized reset or release arrives
- **THEN** the consumer applies and acknowledges it without a render tick
- **AND** a staged event is not falsely consumed

#### Scenario: A context is replaced
- **WHEN** the old context or one of its delayed callbacks replies after replacement
- **THEN** no old event or acknowledgement reaches the replacement consumer or reopens retired data authority
