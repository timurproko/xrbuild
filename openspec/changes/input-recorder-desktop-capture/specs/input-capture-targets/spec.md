## ADDED Requirements

### Requirement: Delivered Desktop input admission

Desktop mouse and keyboard capture SHALL require a live, bounded, authenticated observation source bound to the current managed run, app surface, document and enabled-kind policy. Only input delivered to that focused app SHALL enter its tracks. Host enqueue, synthetic derived pointers and replay SHALL NOT establish physical-input evidence. An idle registered source SHALL remain available without recent events.

#### Scenario: No delivered-input source
- **WHEN** only native send calls or generic codecs exist without a current delivered-input observer
- **THEN** Desktop mouse and keyboard capture remain unavailable rather than recording intended or fabricated delivery

#### Scenario: Focus leaves the managed app
- **WHEN** the current app loses focus while its run continues
- **THEN** observed focus/cancel boundaries are retained and later silence is a gap, not an implicit recording Pause or input from another window

#### Scenario: Document or policy replacement
- **WHEN** a managed document, input policy, source epoch or owning run changes
- **THEN** the old take is fenced and cannot accept delayed input from the old identity or attach silently to the replacement

#### Scenario: Idle digital source
- **WHEN** an enabled registered mouse or keyboard has no delivered events
- **THEN** capture can declare its empty track without a hand-publication freshness requirement

### Requirement: Verified Desktop control frontier

Desktop capture SHALL fence all tracks at each unverified Pause or Resume application frontier. Active time and Max SHALL remain frozen until exact current-consumer application is verified; confirmation SHALL NOT backfill the uncertain interval. A five-second wall deadline SHALL seal only the verified prefix. Events at or beyond a closed frontier SHALL be excluded, including previously admitted future events.

#### Scenario: Lost Pause or Resume reply
- **WHEN** either control applies but its reply is lost and reconciliation remains pending
- **THEN** no track admits uncertain input or advances active time during that interval, regardless of UI polling or input traffic

#### Scenario: Observation equals frontier
- **WHEN** an already admitted event maps exactly to a newly closed unverified frontier
- **THEN** the take seals before that event and later confirmation cannot revive it or make the event valid

#### Scenario: Unverified control expires
- **WHEN** application remains unverified for five monotonic wall seconds
- **THEN** one incomplete verified prefix is saved, or no clip is published if the verified duration is zero
