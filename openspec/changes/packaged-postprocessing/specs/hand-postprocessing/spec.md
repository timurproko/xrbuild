# Spec Delta

## MODIFIED Requirements

### Requirement: Supervised local desktop lifecycle
Explicit Hands sessions, panel-managed desktop runs consuming Hand and hosted offline Hand packages SHALL own optional mesh processing. Requests/results SHALL be authenticated and consumer-epoch bound. The owner SHALL contain its processor tree from birth and use bounded preparation and verified stop/crash cleanup. Optional startup or compatibility failure SHALL preserve skeleton input with a visible reason. Mesh SHALL never acquire a camera lease. Unverified cleanup SHALL not be reported as Stopped. Packaged runs SHALL use their frozen selection and package-relative runtime, without installation or following later preset edits.

#### Scenario: Sidecar crashes or owner exits
- **WHEN** the mesh child crashes or its owning panel/run exits
- **THEN** mesh becomes unavailable, owned processing stops and ordinary hand input is not changed by mesh cleanup

#### Scenario: Uncooperative child and descendants
- **WHEN** a processor ignores Stop or pipe EOF, blocks in preparation, or leaves an owned descendant alive
- **THEN** bounded forced containment ends the owned tree without signalling any foreign process or relying on a reused numeric PID

#### Scenario: Stop races startup or replacement
- **WHEN** cancellation arrives during spawn, preparation, configure or processor replacement
- **THEN** no late completion can revive retired processing and cleanup completion is based on verified owned-process termination

#### Scenario: Hands Start pins optional processing
- **WHEN** the person explicitly starts Hands with saved post-processing configuration
- **THEN** that session owns its pinned initial mesh selection/settings alongside the provider, without waiting for optional preparation before skeleton delivery
- **AND** a missing processor/runtime or failed preparation does not fail acquisition or start another provider

#### Scenario: Hands page loss or provider crash
- **WHEN** the owning page disappears, its heartbeat expires, its provider crashes or the panel exits
- **THEN** session-owned mesh requests and credentials retire and its contained processing drains through verified cleanup

#### Scenario: Packaged app starts without the author workspace
- **WHEN** a hosted Hand package starts with a frozen mesh selection
- **THEN** the host starts its contained supervisor and creates an ephemeral app-only runtime handle while validating and preparing the runtime independently of skeleton acquisition
- **AND** missing or modified runtime files produce skeleton fallback without installation or choosing another layer

### Requirement: Excluded contexts remain skeleton-only
Browser previews, published web builds and unmanaged launches SHALL not use the optional mesh sidecar. Offline packages SHALL include the committed post-processing selection, its runtime and its supervisor through the build pipeline, with package-relative paths only. The global mesh selection SHALL not block excluded operations or be implicitly erased. Credentials and machine-local paths SHALL not enter portable output. Hands SHALL disclose the remaining limitation in one line.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a mesh layer selected
- **THEN** the package contains the layer runtime and supervisor and runs the mesh on a machine without the author's workspace
