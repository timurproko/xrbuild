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

Every native cleanup SHALL own its document address, token and native deadline from creation, independent of policy ownership or live resync. Every transaction-ending path SHALL disarm that exact guard token. Core-lane loss SHALL preserve the cleanup's original deadline. Expiry SHALL end replay ownership without bypassing neutral live evidence; late receipts SHALL change nothing.

#### Scenario: Takeover unconfirmed when the core lane is lost
- **WHEN** the core lane is lost while a takeover guard has not confirmed
- **THEN** the cleanup ends at the native deadline, the gate is free for a later adoption and live input returns only after neutral evidence

#### Scenario: Release unconfirmed after policy ownership ended
- **WHEN** release has ended policy ownership but its cancellation guard is still unconfirmed as the core lane is lost
- **THEN** the reserved cancellation becomes Lost and retains its own original address, token and creation-time deadline even if live neutral evidence cleared the separate ownership address
- **AND** after expiry a fresh live down/up without an intervening move produces its ordinary click rather than an old cleanup cancellation

#### Scenario: Cleanup and live interleavings retain transaction lifetime
- **WHEN** Pause, blur, release or takeover cleanup is interleaved with no event, live move, live up, live down or focus loss before core-lane loss
- **THEN** its exact guard is disarmed by its original deadline and a subsequent fresh live click arrives once without old cleanup cancellation

#### Scenario: Late receipt after expiry
- **WHEN** the withheld guard receipt arrives after the deadline expired
- **THEN** no native input, cancellation or capture loss is produced
