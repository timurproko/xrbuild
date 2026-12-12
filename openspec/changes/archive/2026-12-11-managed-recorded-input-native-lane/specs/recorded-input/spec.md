## ADDED Requirements

### Requirement: Ordered managed native consumer lane
Managed native recorded input SHALL use an authenticated, document-bound lane separate from latest-wins pose delivery. It SHALL retain one global unconsumed event and reserved control/cancellation capacity with finite byte/count bounds. Adoption, event and control results SHALL be exact applied consumer receipts, not network admission, native enqueue or rendered frames.

#### Scenario: An event stalls before another kind
- **WHEN** a managed consumer has not applied the first admitted event
- **THEN** a later kind cannot overtake it or gain independent credit
- **AND** Stop/reset remains available without waiting for the data slot

#### Scenario: Old or forged receipt
- **WHEN** a receipt has a wrong role, operation, run, browser/context, nonce, consumer, lease or timeline binding
- **THEN** it cannot grant credit or update replacement authority

#### Scenario: No production kind implementation
- **WHEN** the current runtime has no registered real kind sink
- **THEN** the connected lane advertises no production replay target or native input mode

### Requirement: Native authority lifecycle and cleanup-only return
Native data admission SHALL require the owning managed host and actual CEF main-frame/context. Core SHALL resolve exact root or approved-child input policy independently of page claims. Context loss, navigation, reconnect or host loss SHALL retire old data authority. A retired consumer SHALL retain only the exact cleanup path; replacement registration SHALL wait for verified cleanup.

#### Scenario: Launcher-child document transition
- **WHEN** the actual native frame moves from the root to a core-approved child
- **THEN** the prior consumer/lease is retired and the new incarnation uses the child policy
- **AND** copied URL metadata in an ordinary browser or foreign frame grants nothing

#### Scenario: Consumer cannot prove release
- **WHEN** the retired consumer is unreachable or cannot acknowledge cleanup/live resync
- **THEN** activity remains failed/busy or awaiting verified resync rather than falsely reporting restored live delivery
