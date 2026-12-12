## ADDED Requirements

### Requirement: Automatic managed hands adapter binding

The runtime SHALL bind a managed hands adapter to its native recorded-input consumer, reusing the shared recorded hand source, hand ingress input clock and contact re-arm barrier rather than private copies. It SHALL report hands available only when the app's hand policy is native, and SHALL sample recorded hands in its normal render path while replay owns hands.

#### Scenario: Hand policy is not native
- **WHEN** the app runs with hand policy off or WebXR
- **THEN** the hands mode is reported unavailable and adoption of a hands track is refused before any gate changes

#### Scenario: Replay owns hands
- **WHEN** the managed hands adapter has adopted a hands track
- **THEN** the render path samples the recorded source at the replay position and passes visible-capture evidence to interaction, and live frames go only to the fresh-live fence
