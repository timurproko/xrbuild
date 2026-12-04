# Hand postprocessing delta

## ADDED Requirements

### Requirement: Packaged published mesh admits one app document
Only the owning host's top-frame document matching its frozen published HTTPS URL, origin, app identity and exact route SHALL receive packaged mesh access. Foreign frames, other apps on the same origin and unmanaged browsers SHALL NOT receive that access. Admission SHALL use authoritative browser document identity, not page-supplied identity alone. Missing or invalid admission SHALL preserve skeleton-only app operation.

#### Scenario: Selected published app
- **WHEN** a compatible published app loads at the package's exact frozen address in the owning host's top frame
- **THEN** it can send final-pose copies to the packaged local CPU mesh and receive validated geometry without accessing author workspaces or fetching hand-module bytes

#### Scenario: Foreign origin
- **WHEN** a page on another origin asks for mesh or copies admission fields
- **THEN** the host refuses access without supplying a mesh capability or geometry

#### Scenario: Foreign frame
- **WHEN** a same-origin or cross-origin child frame, popup or other browser requests mesh, including through a borrowed bridge function
- **THEN** it is refused because it is not the admitted owning top-frame context

#### Scenario: Same-origin other app
- **WHEN** a different path, query route or fragment route on the admitted origin requests mesh
- **THEN** it is refused even if it supplies the admitted app's identity

### Requirement: Published mesh capabilities retire with their document
Ephemeral mesh capabilities SHALL be issued only after admission and bound to host instance, document generation, exact route and one consumer epoch. Navigation, redirect, context loss and host shutdown SHALL revoke admission before further mesh dispatch or delivery. Reused admission grants, retired credentials, duplicate requests and foreign epochs SHALL NOT attach another consumer or revive retired geometry. Credentials SHALL NOT enter URLs, logs or published output.

#### Scenario: Redirect leaves the app
- **WHEN** initial loading or later navigation redirects to a foreign origin or a different app route on the same origin
- **THEN** any earlier admission is revoked and the destination has no mesh access

#### Scenario: Navigation races a reply
- **WHEN** the admitted page navigates while a mesh request is in flight
- **THEN** dispatch eligibility retires immediately and the old reply cannot deliver geometry to the new document

#### Scenario: Replayed capability or request
- **WHEN** a captured grant, token or authenticated message is reused by another host, frame, document, consumer epoch or duplicate sequence
- **THEN** it is refused without replacing the current consumer or extending its lease

#### Scenario: Same-address reload
- **WHEN** the selected app reloads its exact address
- **THEN** the new document requires fresh admission and cannot reuse its predecessor's capability or geometry

#### Scenario: Same-document route change
- **WHEN** history navigation or fragment changes move the page away from its exact admitted route without replacing the script context
- **THEN** its admission is revoked and retained bridge handles cannot regain access on a return to the route

### Requirement: Published mesh transport preserves browser isolation
Published mesh SHALL use authenticated document-scoped bounded transport without wildcard CORS, browser-wide mesh access or weakened mixed-content or local-network policy. Blocked HTTPS-to-loopback traffic SHALL use the authenticated native page bridge rather than weaker browser settings. Pose and geometry limits, one in-flight plus newest pending work, deadlines, epoch checks and skeleton independence SHALL remain unchanged.

#### Scenario: Browser blocks local transport
- **WHEN** actual embedded-browser HTTPS or local-network policy blocks direct published-page requests to loopback
- **THEN** the admitted page exchanges the same bounded pose/geometry data through its authenticated host page bridge without permission bypasses

#### Scenario: Oversized or stalled bridge traffic
- **WHEN** mesh traffic is malformed, oversized, stale or stalled
- **THEN** it is refused or expires under finite existing limits without blocking app rendering, skeleton delivery or interaction

#### Scenario: Missing compatible runtime
- **WHEN** the published app has an older incompatible SDK, the mesh runtime is unavailable or admission fails
- **THEN** the app runs skeleton-only with neutral bounded status text and no automatic installation or provider substitution

#### Scenario: Published content needs network
- **WHEN** the selected published content is unavailable over the network
- **THEN** the package does not claim offline app-content availability even though its hand module remains local

## MODIFIED Requirements

### Requirement: Supervised local desktop lifecycle
Only Hands sessions, panel-managed desktop Hand runs and verified hosted Hand packages SHALL own optional mesh processing with authenticated, consumer-epoch-bound traffic, containment from birth, bounded preparation and verified stop/crash cleanup. Mesh SHALL never acquire a camera lease. Optional startup or compatibility failures SHALL preserve skeleton input with a visible reason. Unverified cleanup SHALL not be reported as Stopped.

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
- **AND** the package uses only its frozen selection and package-relative runtime, without installation or following later preset edits

### Requirement: Excluded contexts remain skeleton-only
Browser previews, ordinary published web builds and unmanaged launches without verified portable metadata SHALL NOT use the optional sidecar. A verified hosted package MAY admit only its frozen published app document. Both Embed modes SHALL carry the same selected CPU mesh and provider prerequisites locally. Credentials and author paths SHALL NOT enter output. Mesh SHALL NOT block excluded operations or erase choices; Hands SHALL disclose the limitation in one line.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a supported CPU mesh selected, with either Embed value
- **THEN** the pipeline requires its declared runtime and supervisor so the verified package can run without the author's workspace

#### Scenario: Embed off with an enabled mesh
- **WHEN** a Hand app requests a package with Embed off and a supported CPU mesh
- **THEN** its selected tracker and mesh closure is included exactly as for Embed on, alongside the canonical published app URL, without a mesh-specific refusal
- **AND** only the owning host's admitted selected app can use that local mesh; ordinary browsers visiting the publication remain skeleton-only

#### Scenario: Embed off without mesh
- **WHEN** a package requests Embed off with mesh None or disabled
- **THEN** the existing published-address precondition remains and output does not claim an offline app guarantee
