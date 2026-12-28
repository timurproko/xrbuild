## MODIFIED Requirements

### Requirement: Published mesh capabilities retire with their document
Ephemeral mesh capabilities SHALL be issued only after admission and bound to host instance, document generation, exact route and one consumer epoch. Navigation, redirect, context loss and host shutdown SHALL revoke admission before further mesh dispatch or delivery. Reused grants, retired credentials, duplicate sequences and foreign epochs SHALL NOT attach another consumer or revive retired geometry. Credentials SHALL NOT enter URLs, logs or published output.

#### Scenario: Redirect leaves the app
- **WHEN** initial loading or later navigation redirects to a foreign origin or a different app route on the same origin
- **THEN** any earlier admission is revoked and the destination has no mesh access

#### Scenario: Navigation races a reply
- **WHEN** the admitted page navigates while a mesh request is in flight
- **THEN** dispatch eligibility retires immediately and the old reply cannot deliver geometry to the new document

#### Scenario: Replayed capability or request
- **WHEN** a captured grant, token or authenticated message is reused by another host, frame, document, consumer epoch or duplicate sequence
- **THEN** it is refused without replacing the current consumer or extending its lease

#### Scenario: Retry before streaming
- **WHEN** the same admitted document retries an unanswered connect within its initial-consumer budget and before frame traffic starts
- **THEN** a fresh request sequence for the bound epoch can finish negotiation without attaching another consumer, renewing the initial deadline or delivering a response from the superseded attempt

#### Scenario: Connect after streaming begins
- **WHEN** a connect is sent after the admitted document has started valid mesh frame traffic
- **THEN** it is refused without resetting that consumer's frame sequence or active-consumer deadline

#### Scenario: Same-address reload
- **WHEN** the selected app reloads its exact address
- **THEN** the new document requires fresh admission and cannot reuse its predecessor's capability or geometry

#### Scenario: Same-document route change
- **WHEN** history navigation or fragment changes move the page away from its exact admitted route without replacing the script context
- **THEN** its admission is revoked and retained bridge handles cannot regain access on a return to the route

### Requirement: The SDK mesh consumer retries an unanswered connection
A standard SDK mesh consumer whose connection attempt gets no reply within its two-second limit, or fails before any reply, SHALL try again with the same consumer epoch until an attempt connects or the consumer closes. The first retry SHALL follow at once and later ones after pauses of at most five seconds. A gateway reply SHALL end the attempts, including a refusal or a negotiation the consumer cannot use. A local page-bridge deadline is not a gateway reply.

#### Scenario: First connection reply arrives late
- **WHEN** a managed gateway handles a consumer's first connection but its reply reaches the consumer after the two-second limit
- **THEN** the consumer connects again with the same epoch, the gateway accepts it and the consumer's hand frames reach the gateway

#### Scenario: Published bridge reply arrives late
- **WHEN** the packaged gateway handles an admitted page's first mesh connect but the bridge does not deliver the reply within two seconds
- **THEN** the page retries with the same epoch, exchanges hand frames for validated geometry and draws the mesh without reloading or interrupting skeleton input

#### Scenario: Gateway refuses or cannot negotiate
- **WHEN** the gateway answers a connection with a refusal or a negotiation the consumer cannot use
- **THEN** the consumer stays skeleton-only and sends no further connection attempt

#### Scenario: Consumer closes while waiting to retry
- **WHEN** the consumer closes after a failed attempt and before its next one
- **THEN** it sends no further connection attempt
