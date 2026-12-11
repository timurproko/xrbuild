# Spec Delta

## ADDED Requirements

### Requirement: Managed recorded-track eligibility

Managed replay SHALL negotiate actual enabled kind/schema/mode support for the running panel-owned native app and automatically select all supported recorded tracks. Unsupported tracks SHALL remain stored and reported without a delivery claim. A supported track that is disabled, unavailable or invalid SHALL fail admission rather than disappear. At least one track SHALL be admitted; no per-track chooser SHALL be added.

#### Scenario: Mouse and keyboard without Hand
- **WHEN** a compatible running app enables mouse and keyboard but no Hand input
- **THEN** it can adopt supported recorded mouse/keyboard tracks without a tracker or Hand prerequisite

#### Scenario: Unsupported projection versus failed supported track
- **WHEN** a clip contains an unsupported kind and a supported but disabled keyboard track
- **THEN** the unsupported track is reported as omitted, but the disabled supported track refuses adoption of the computed set rather than being silently omitted too

#### Scenario: Selected project differs from active app
- **WHEN** the person selects another project while an app is running
- **THEN** track compatibility and commands stay bound to the actual running consumer, not that selection

#### Scenario: Older or excluded execution context
- **WHEN** a host/runtime is older or the target is unmanaged, packaged, browser-only, immersive XR, icon rendering or background Debug
- **THEN** it does not claim managed replay support and gives applicable existing unavailable or rebuild/relaunch guidance without fallback to another target

### Requirement: Atomic consumer-bound recorded adoption

The computed replay set SHALL adopt atomically at the actual consumer boundary, bound to the owned run, authoritative document, consumer, lease and timeline. Positive adoption SHALL follow gating/reset of every admitted kind; Playing SHALL require reconstruction completion. Send, enqueue, render and profile acknowledgements SHALL NOT substitute for adoption or event consumption.

#### Scenario: One adapter cannot adopt
- **WHEN** one supported track fails while other adapters are tentatively gating realtime
- **THEN** every tentative gate retires and acknowledged cancellation/resynchronization is required, never a partially playing clip

#### Scenario: Lost or foreign receipt
- **WHEN** an observer, retired consumer or wrong timeline supplies a receipt, or an adoption receipt is lost
- **THEN** it cannot grant delivery credit or revive playback; uncertain results are reconciled or retired and unreachable cleanup is not claimed complete

#### Scenario: Adoption while renderer-paused
- **WHEN** the current app is paused and a compatible computed set adopts
- **THEN** control/reset/reconstruction service remains available outside renderer ticks and the target remains paused

### Requirement: Managed recorded document and Launcher fences

Navigation, redirect, route change, reload, reconnect, context loss, consumer replacement and run retirement SHALL retire replay before replacement delivery. A trusted Launcher descendant SHALL inherit only its existing allowed input/profile policy, never a recorded lease. Replacement consumers SHALL require fresh authoritative registration and explicit Play; copied page metadata SHALL NOT establish authority.

#### Scenario: Compatible nested child and return
- **WHEN** a replaying Launcher opens a trusted compatible child, nested child or returns to its root
- **THEN** the prior lease retires and the newly registered document requires a new explicit Play with its actual supported/enabled tracks

#### Scenario: Borrowed authority or delayed work
- **WHEN** an iframe, popup or other browser copies launch fields, or an old event, text transaction, ACK or mesh reply arrives after navigation
- **THEN** it cannot affect the current document or regain a retired source

### Requirement: Ordered bounded managed typed delivery

The managed transport SHALL preserve the shared global order and single event credit across admitted tracks, with per-kind/aggregate finite bounds and reserved cancellation controls. Consumption SHALL be acknowledged only after the actual kind consumer applies the event once. Coalescing, independent per-track overtaking, reconnect seeding, silent loss and unbounded queues SHALL NOT occur.

#### Scenario: Keyboard release follows delayed movement
- **WHEN** a mouse or hand event is delayed and a later recorded key-up is available
- **THEN** the key-up does not overtake it; the shared frontier buffers or fails honestly while Stop/cancellation remains serviceable

#### Scenario: Duplicate or uncertain event
- **WHEN** the last event is retried exactly, a different payload reuses its sequence, or a result is uncertain
- **THEN** the shared exact-duplicate receipt rule prevents reprocessing and invalid/uncertain delivery cannot silently execute twice

#### Scenario: Empty or unsupported-only interval
- **WHEN** admitted tracks have no events during part of the range or only unsupported tracks have events there
- **THEN** shared time can reach Out without inventing input, falsely claiming omitted delivery or waiting for a recent key/mouse event

### Requirement: Native mouse replay uses the app input route

A supported native mouse adapter SHALL reproduce its declared app-surface movement, buttons, modifiers, wheel and capture/focus boundaries through the current app's normal event/default-action route with verified consumer evidence. Mapping SHALL respect the current viewport/stereo policy. It SHALL NOT use OS input injection, move the system cursor, resize the viewport or claim unsupported relative/capture modes work.

#### Scenario: Drag and wheel reach normal consumers
- **WHEN** a compatible native app receives recorded drag, button and wheel events
- **THEN** its app listeners and standard input controls observe the declared mapping/order and receipt follows actual consumer application rather than native enqueue

#### Scenario: Incompatible mapping or mode
- **WHEN** required pointer mapping or mode cannot be represented by the current consumer
- **THEN** admission/delivery fails honestly rather than guessing coordinates, taking physical capture or redirecting events

### Requirement: Native keyboard replay includes typing exactly once

A supported native keyboard adapter SHALL reproduce declared physical keys, repeats, modifiers and app-delivered typing/edit/composition transactions, including editable/secure fields without new consent or field exclusions. Each transaction SHALL have one authoritative replay route so native characters/default edits and committed text cannot insert twice. A key-only or untrusted-event approximation SHALL NOT claim complete typing support.

#### Scenario: Physical key and text association
- **WHEN** a recorded key transaction includes native character or composition/edit commit evidence
- **THEN** actual app listeners/default editing receive the declared transaction once, with matching consumer proof rather than an extra independent text insertion

#### Scenario: Editable and secure test fields
- **WHEN** the enabled keyboard track targets an editable or secure field inside the authorized app
- **THEN** typing remains in scope without added consent/suppression, and only the transaction's app-delivered edit is replayed rather than reading the global clipboard or restoring an input-value snapshot

#### Scenario: Required typing mode unavailable
- **WHEN** a supported keyboard track needs a mode whose default action or cancellation cannot be verified
- **THEN** it fails with the applicable mode/sink reason rather than dropping its text and reporting successful key-only replay

### Requirement: Selected-track ownership and cancellation

Only admitted kinds SHALL replace realtime and reset their owned state. Digital cancellation SHALL neutralize leased keys, repeats, modifiers, composition, buttons and logical capture under the shared policy without deferred text commit or ordinary click/drop activation. Unrelated live kinds and shell/security controls SHALL remain available. Arbitrary application-defined effects SHALL NOT be described as rolled back or universally suppressed.

#### Scenario: Mouse and keyboard are admitted
- **WHEN** a mixed mouse/keyboard lease pauses, seeks, releases or fails
- **THEN** those owned states neutralize before acknowledgement while unadmitted hands/controllers are not reset

#### Scenario: Hand-only lease beside physical input
- **WHEN** only a recorded hand track owns its source and physical mouse/keyboard stays live
- **THEN** hand cleanup does not cancel unrelated digital input, and hand-derived pointer output is not counted as another physical mouse track

#### Scenario: App observes cleanup
- **WHEN** application code observes an adapter cancellation notification
- **THEN** its declared cleanup/default-action coverage remains truthful without claiming arbitrary app side effects or external operations can be undone

### Requirement: Managed typed Pause and seek reconstruction

Pause SHALL serialize across the admitted set, freeze the shared input position and neutralize digital holds without stopping control liveness. Seek/range SHALL reconstruct owned per-kind state silently under a new timeline before completion. Digital state SHALL use checkpoints/transitions rather than a hand-only lookback. No historical text, clicks, repeats or held downs SHALL be emitted, and application state SHALL NOT rewind.

#### Scenario: Seek inside a long digital hold
- **WHEN** seek lands within a key/modifier/button hold begun minutes earlier
- **THEN** checkpoint reconstruction recognizes it without replaying prior actions or synthesizing a press, and later eligible release/neutral transitions re-arm normally

#### Scenario: Long Pause and Resume
- **WHEN** a mixed clip pauses for sixty seconds while digital controls are held
- **THEN** clip time remains frozen, leased digital state neutralizes, wall deadlines remain real, and Resume does not re-press checkpoint-held controls or skip input

#### Scenario: Seek preview while paused
- **WHEN** the current paused consumer acknowledges per-kind reconstruction
- **THEN** supported preview/reset drawing updates in the same viewport without stepping application simulation, retyping history or unpausing

### Requirement: Focus and idle gaps do not invent Pause

Recorded focus/cancel boundaries SHALL neutralize the affected track and then allow known gaps and other tracks to continue on the shared clock. Focus loss SHALL NOT create a pause-until-explicit-resume mode. Input SHALL remain scoped to the authorized app; an unavailable required sink/authority at a due event SHALL fail/release rather than steal focus, redirect to panel controls or silently skip input.

#### Scenario: Blur with another track active
- **WHEN** a recorded keyboard blur is followed by a gap while mouse or hand events continue
- **THEN** the keyboard boundary is applied and the clip continues without explicit resume or invented key releases in place of missing events

#### Scenario: Actual sink disappears
- **WHEN** a due event cannot reach its required authorized consumer/sink
- **THEN** playback fails/releases honestly without focusing an OS window or typing into a recorder/panel field

### Requirement: Per-kind live input resynchronization

Stop, Out, failure and owner retirement SHALL fence recorded work and acknowledge only verified cleanup followed by per-kind live resynchronization. Muted deliveries SHALL NOT be restored. Idle digital input SHALL use an app-scoped state barrier rather than hand freshness; held/unknown state SHALL NOT become new presses. Neither release nor replay SHALL start/stop hardware, substitute a provider or stop the app.

#### Scenario: Live digital input is held at Stop
- **WHEN** replay releases while a physical key/button is held or app-scoped producer state is unknown
- **THEN** the adapter remains appropriately disarmed/awaiting resync and later real transitions re-arm without synthesizing downs or requiring a recent event to claim an idle producer healthy

#### Scenario: Owner disappears while paused or buffering
- **WHEN** the extension/controller/document retires with an event staged
- **THEN** all admitted old work is revoked, controls still service cleanup and no late receipt revives that lease

### Requirement: Application-only input provenance and privacy

Capture/replay coordination SHALL distinguish physical, derived, replay and cleanup origins so injected data and hand-derived pointer duplicates do not become another physical recording. Application typing remains local sensitive test data and SHALL NOT enter routine logs, telemetry, app packages or source exports. Panel/drawer/settings/Hands camera controls, OS hooks and independent clipboard reads SHALL remain outside application recording.

#### Scenario: Mixed hand and mouse activity
- **WHEN** a hand produces derived pointer output while physical or replay mouse events also occur
- **THEN** source ownership stays distinguishable, physical capture excludes derived/replay/cleanup duplicates and unrelated admitted/unadmitted kinds follow their own policy

#### Scenario: Typing is recorded for tests
- **WHEN** enabled app input includes typing and secure-field transactions
- **THEN** recording retains the accepted input locally without hidden field filtering, uploads or routine payload logging, and synthetic text is used for committed fixtures
