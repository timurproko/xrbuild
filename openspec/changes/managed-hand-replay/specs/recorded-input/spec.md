## ADDED Requirements

### Requirement: Shared per-kind native lane

The managed native bridge SHALL run every native-delivered kind through one shared lane machinery: per-kind ownership, one data and one reserved cancellation association, token-bound guard receipts, takeover before adoption, focus-loss and lost-lane cleanup. Adding a kind SHALL NOT change another kind's packets, refusals or outcomes.

#### Scenario: Mouse behaviour is unchanged by the shared lane
- **WHEN** existing managed mouse replay, takeover, focus loss, Pause, Stop and core-lane loss run on the shared lane
- **THEN** the app observes the same native events, receipts, refusals and live resync as before the refactor

#### Scenario: Multi-kind adoption waits for every takeover
- **WHEN** an adoption admits several native kinds and one kind's takeover is still unconfirmed
- **THEN** the renderer does not see the adoption until every admitted kind's takeover completed
- **AND** a failed takeover refuses the whole adoption and abandons every gated kind

### Requirement: Bounded native cleanup after core-lane loss

A native cleanup started or still in flight when the core lane is lost SHALL be bounded by the token-bound native deadline. On expiry the lane SHALL disarm only that token, end replay ownership and keep live input muted until neutral evidence. Late receipts SHALL change nothing.

#### Scenario: Takeover unconfirmed when the core lane is lost
- **WHEN** the core lane is lost while a takeover guard has not confirmed
- **THEN** the cleanup ends at the native deadline, the gate is free for a later adoption and live input returns only after neutral evidence

#### Scenario: Late receipt after expiry
- **WHEN** the withheld guard receipt arrives after the deadline expired
- **THEN** no native input, cancellation or capture loss is produced

### Requirement: Managed app hand delivery

A managed app whose hand input is selected SHALL advertise `hands/provider-hands-v1/raw` and replay one admitted hands track as the app's hand input, through its current profile, correction, filters, gestures, interaction and mesh, with the shared replay clock. Mixed mouse and hands clips SHALL be refused until a later change.

#### Scenario: Hands clip into a running app
- **WHEN** a synthetic v3 clip with one hands track is played into a running managed app with hand input selected
- **THEN** each recorded observation enters the app's own hand ingress once and the app's interaction sees it

#### Scenario: Seek reconstructs without history
- **WHEN** playback seeks or changes range inside a recorded pinch or grab
- **THEN** the app's hand state is reconstructed from the bounded one-second causal warm-up without emitting historical gestures, and a held pinch or grab needs visible neutral before a later activation

#### Scenario: Delayed next hand observation clamps sampling
- **GIVEN** a managed consumer negotiates the additive inputFrontiers version 1 feature
- **WHEN** offset 0 is consumed with the next hands offset 16 known and wall time advances to 32 before offset 16 arrives
- **THEN** hand sampling stays at 16 until that observation is consumed, without weakening the shared source's event-frontier check
- **AND** an absent frontier still permits ordinary gap aging, while older consumers retain their existing request shape

#### Scenario: Mixed clip
- **WHEN** a clip has both a supported mouse track and a supported hands track for the target
- **THEN** playback refuses before adoption

### Requirement: Managed hand ownership, release and fresh-live return

While replay owns hands, live native hand frames SHALL NOT reach the app's ingress, interaction or mesh. Pause SHALL freeze the drawn hand and hold. Stop, Out, seek, range and core-lane loss SHALL cancel held gestures without activation. Live hands SHALL return only with a frame newer than the release sequence and capture-time watermarks within the freshness bound, and after Resume when released while paused.

#### Scenario: Stop during a recorded pinch
- **WHEN** playback stops while a recorded pinch or grab is held in the app
- **THEN** the hold ends as cancelled with no click or activation and the replay hand is cleared

#### Scenario: Core lane lost while hands are owned
- **WHEN** the core lane is lost during hands replay
- **THEN** native asks the document's runtime to release within the native deadline and no pinch or grab stays held

#### Scenario: Stale live frame after release
- **WHEN** a live frame at or below the release sequence, captured before release, older than the freshness bound, or captured during Pause arrives after release
- **THEN** it is refused and ownership stays awaiting live resync until a fresh frame arrives
