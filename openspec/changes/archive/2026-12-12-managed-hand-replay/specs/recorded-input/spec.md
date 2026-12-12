## ADDED Requirements

### Requirement: Shared per-kind native lane

The managed native bridge SHALL run every native-delivered kind through one shared lane machinery: per-kind ownership, one data and one reserved cancellation association, token-bound guard receipts, takeover before adoption, focus-loss and lost-lane cleanup. Adding a kind SHALL NOT change another kind's packets, refusals or outcomes.

#### Scenario: Mouse behaviour is unchanged by the shared lane
- **WHEN** existing managed mouse replay, takeover, focus loss, Pause, Stop and core-lane loss run on the shared lane
- **THEN** ordinary delivery retains its native events, receipts, refusals and verified live resync, with unverified cleanup using the explicit fail-open rule below

#### Scenario: Multi-kind adoption waits for every takeover
- **WHEN** an adoption admits several native kinds and one kind's takeover is still unconfirmed
- **THEN** the renderer does not see the adoption until every admitted kind's takeover completed
- **AND** a failed takeover refuses the whole adoption and abandons every gated kind

### Requirement: Bounded native cleanup after core-lane loss

Native cleanup SHALL own its document, token and deadline from creation. One terminal function SHALL disarm exact tokens and, on expiry or any unverified end, free both slots, release native ownership and return live input unconditionally. It SHALL report cleanup-unverified, not claim the app's old press was released. Replay admission may remain unavailable; live input SHALL NOT stay muted. Late receipts SHALL change nothing.

#### Scenario: Takeover unconfirmed when the core lane is lost
- **WHEN** the core lane is lost while a takeover guard has not confirmed
- **THEN** by its native deadline the guard and ownership are ended and live input returns without requiring neutral evidence or another release caller

#### Scenario: Release unconfirmed after policy ownership ended
- **WHEN** release has ended policy ownership but its cancellation guard is still unconfirmed as the core lane is lost
- **THEN** the reserved cancellation becomes Lost and retains its own original address, token and creation-time deadline even if live neutral evidence cleared the separate ownership address
- **AND** after expiry a fresh live down/up without an intervening move produces its ordinary click rather than an old cleanup cancellation

#### Scenario: Cleanup and live interleavings retain transaction lifetime
- **WHEN** Pause, blur, release or takeover cleanup meets no event, live move/up/down, focus loss, hash retirement, navigation, core-lane loss or caller abort, with on-time, late or absent receipts
- **THEN** every unverified end disarms its guards, frees both slots and releases native ownership unconditionally by the original deadline, and a fresh live down/up clicks once without a prior neutral event
- **AND** on-time verified Pause or blur can retain its active replay until normal Stop, whose verified release retains ordinary neutral resync

#### Scenario: Same-document retirement interrupts pending Pause cleanup
- **WHEN** a hash change retires the consumer while Pause cleanup is pending and its release fails behind that occupied slot
- **THEN** cleanup ends through the fail-open terminal function even while the core lane stays connected, reports cleanup-unverified and permits the next fresh live down/up to click once

#### Scenario: Late receipt after expiry
- **WHEN** the withheld guard receipt arrives after the deadline expired
- **THEN** no native input, cancellation or capture loss is produced

## MODIFIED Requirements

### Requirement: Replay mouse ownership and fresh-live barrier

Adoption SHALL gate live mouse before its applied ACK. Verified release SHALL use app-scoped neutral/live resync without replaying muted state. Unverified cleanup SHALL instead free native gates and return live input unconditionally, reporting cleanup-unverified rather than claiming the app's old press was released. Replay admission may remain unavailable; unrelated live kinds and shell controls SHALL remain independent.

#### Scenario: Fresh live input arrives during replay
- **WHEN** live movement, button or wheel input arrives before or during mouse replay ownership
- **THEN** gated or old-generation input cannot reach the app or masquerade as replay consumption
- **AND** app-scoped physical state can still supply the later neutral/resync barrier

#### Scenario: A physical button is held at release
- **WHEN** replay releases while the app-scoped physical state includes a held button
- **THEN** release cannot synthesize a press from that state, and later neutral evidence followed by a fresh down is required for activation

#### Scenario: No trustworthy live snapshot
- **WHEN** release cannot establish app-scoped focus or physical state
- **THEN** replay state remains awaiting-live-resync or failed rather than claiming verified cleanup or polling unrelated desktop input
- **AND** an unverified cleanup end must not mute the owner's live input
