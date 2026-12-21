# raw-hand-publications Specification

## Purpose

Provides passive, bounded observation of actual hand-provider publications before live delivery drops, allowing plugins to consume original evidence without acquiring or controlling hardware.

## Requirements

### Requirement: Both producers expose before-drop publications

Core SHALL observe actual native hand callbacks in managed Hand apps and headless Hands sessions before latest-wins replacement, ID remapping, global adjustments or filtering. It SHALL validate bounded callback data and own the complete valid observation before borrowed memory can be reused. Observation SHALL NOT acquire another provider lease, start hardware or alter live processing.

#### Scenario: Callback memory is reused
- **WHEN** a provider changes its callback buffer immediately after returning in either producer
- **THEN** the observer retains the original complete values independently of that buffer and of later subscriber mutations

#### Scenario: Rendering is slow or paused
- **WHEN** multiple callbacks arrive before a live consumer samples, or while that consumer is paused
- **THEN** observation preserves publication order within its advertised bounds instead of sampling or deduplicating the live newest-frame slot

### Requirement: Original evidence and publication identity

Each observation SHALL identify its source owner, provider, target instance, session and epoch, with a strictly increasing dedicated publication sequence. It SHALL preserve original capture/publication clocks, native capabilities and complete hand fields at round-trip precision, independently of mixed host-channel sequence. Repeated poses, equal capture times and genuine zero-hand frames SHALL remain observations.

#### Scenario: Empty or unchanged publication
- **WHEN** valid callbacks contain zero hands, low confidence, equal capture times or unchanged consecutive poses
- **THEN** each remains a distinct publication with intact original clocks and no fabricated hands or debounce time

#### Scenario: Full native payload
- **WHEN** a callback carries up to 255 hands with 21 keypoints/scores, optional pinch/grab/palm data, native IDs, flags and reserved bytes
- **THEN** owned raw data retains every native field without display-capacity truncation, confidence rescaling, ID remapping or precision loss

### Requirement: Rejected publications are explicit gaps

Invalid or sanitized callback output SHALL NOT be presented as intact raw data or genuine empty detection. Publication attempts excluded by validation SHALL produce bounded diagnostic gap information tied to their sequence and epoch, without unsafe pointer reads or invented clocks. Raw observation validation SHALL NOT change the existing live path's admitted-peer or rejection policy.

#### Scenario: One hand is malformed
- **WHEN** a safely bounded callback contains an invalid hand beside valid peers
- **THEN** the raw stream reports a rejected-publication gap rather than a shortened intact sample, while the existing live policy remains independent

#### Scenario: Unsafe header
- **WHEN** a callback has invalid count, pointer contract or clock/header values
- **THEN** it produces no raw pose, no invented capture time and no fresh-source eligibility, with only bounded diagnostic evidence

### Requirement: Bounded nonblocking delivery and terminal loss

Every observation stage SHALL have advertised finite count/byte limits and SHALL never wait for consumer capacity, network, storage or plugin work on acquisition callbacks. Overflow, contention loss, transport loss and source retirement SHALL be explicit. A terminal control record SHALL remain deliverable independently of a full pose queue, identifying the accepted prefix and first missing sequence when known.

#### Scenario: Observer cannot keep up
- **WHEN** a native, transport, broker or subscriber observation bound is exhausted
- **THEN** that observation stream terminates visibly with its loss reason rather than silently dropping/coalescing raw samples, growing memory or blocking acquisition
- **AND** ordinary live input and its acquisition lease continue independently

#### Scenario: Source stops with queued data
- **WHEN** a source stops or its process fails while observations remain queued
- **THEN** accepted observations remain ordered before one terminal result and unverified pending data is not claimed complete

### Requirement: Fresh realtime source eligibility

Eligibility SHALL require an owned running Hand target and a validated intact current-epoch realtime publication whose capture age is at most 250 ms under a checked monotonic mapping. Genuine empty publications SHALL qualify. Run flags, stale delivery, sanitized output, Debug background, Hand-disabled, unmanaged and unsupported targets SHALL NOT qualify. Temporary staleness SHALL differ from terminal retirement.

#### Scenario: Running without fresh data
- **WHEN** a target starts but publishes nothing, stalls beyond 250 ms or delivers old captures recently
- **THEN** eligibility is false with a stable reason, independent of lifetime counts or running status

#### Scenario: Fresh empty source resumes
- **WHEN** a nonretired eligible target publishes a valid fresh empty observation after a temporary stall
- **THEN** eligibility recovers without starting hardware or changing the source epoch

#### Scenario: Ineligible target
- **WHEN** a Debug background run, Hand-disabled app, unmanaged process or old unsupported runtime is present
- **THEN** no eligible recording source is advertised and observation does not attach by guessing a channel URL

#### Scenario: Header lifecycle is not source evidence
- **WHEN** a browser contribution receives an active header target generation or a successful panel status poll without fresh native publication evidence
- **THEN** neither result establishes raw-source eligibility or substitutes for the authenticated source/session epoch

### Requirement: Authenticated epoch-bound passive ownership

Native observation transport SHALL authenticate the current managed process/session and panel without URL credentials or raw-pose logs. Plugin subscriptions SHALL bind to the selected enabled extension and resolved integration home. Source replacement, stop, process loss, extension retirement and shutdown SHALL fence late work and settle subscriptions without transferring them to a new source.

#### Scenario: Old epoch arrives after replacement
- **WHEN** an old callback, packet, queued dispatch or completion arrives after its source or extension retires
- **THEN** it cannot update replacement freshness, publish into replacement subscriptions or revive retired ownership

#### Scenario: Passive discovery and plugin disable
- **WHEN** an extension queries sources or is disabled while observing an existing source
- **THEN** discovery starts no acquisition and disable retires its handles without stopping or releasing the source's provider lease

#### Scenario: Activation returns after retirement
- **WHEN** an extension factory obtains an observation capability but its bounded activation is cancelled or times out before a late factory result
- **THEN** its scoped handles settle under the existing retirement allowance and the late result cannot republish the capability or affect replacement sources

### Requirement: Ordered snapshot of a live observation frontier

A capable raw observation stream SHALL expose an optional bounded frontier established in the native publication order. The receipt SHALL be tied to the same observation epoch and request, identify the accepted publication sequence, and follow all records through that sequence. It SHALL NOT alter, pause or stop provider acquisition.

#### Scenario: Frontier with queued publications
- **WHEN** an observer requests a frontier while the live provider has observations queued
- **THEN** the receipt follows the matching accepted publications and gaps without making the provider callback wait on the observer

#### Scenario: Frontier unavailable or lost
- **WHEN** the current epoch cannot provide a verifiable receipt within the bound or observation loss invalidates it
- **THEN** the observer cannot report a successful frontier or transfer it to another epoch
