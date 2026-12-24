## ADDED Requirements

### Requirement: The SDK mesh consumer retries an unanswered connection

A standard SDK mesh consumer whose connection attempt gets no reply within its two-second limit, or fails before any reply, SHALL try again with the same consumer epoch until an attempt connects or the consumer closes. The first retry SHALL follow at once and later ones after pauses of at most five seconds. A reply SHALL end the attempts, including a refusal or a negotiation the consumer cannot use.

#### Scenario: First connection reply arrives late
- **WHEN** a managed gateway handles a consumer's first connection but its reply reaches the consumer after the two-second limit
- **THEN** the consumer connects again with the same epoch, the gateway accepts it and the consumer's hand frames reach the gateway

#### Scenario: Gateway refuses or cannot negotiate
- **WHEN** the gateway answers a connection with a refusal or a negotiation the consumer cannot use
- **THEN** the consumer stays skeleton-only and sends no further connection attempt

#### Scenario: Consumer closes while waiting to retry
- **WHEN** the consumer closes after a failed attempt and before its next one
- **THEN** it sends no further connection attempt
