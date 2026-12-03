# Spec Delta

## ADDED Requirements

### Requirement: Packaged launch remains responsive during process creation

Packaged mesh SHALL answer authenticated connection and heartbeat requests and expose non-ready status during slow supervisor creation and bootstrap. Stop and expiry SHALL promptly retire launch eligibility without waiting for that work's state lock. Preparation SHALL include contained process startup after verification. Retired work SHALL NOT execute or publish readiness; cleanup SHALL retain ownership until late creation and descendants are verified drained.

#### Scenario: Cold launch outlasts the initial SDK request window
- **WHEN** supervisor creation remains stalled beyond the SDK's two-second initial connection window but within the declared preparation allowance
- **THEN** the gateway answers connection and heartbeat requests promptly with Preparing, status remains readable and the same consumer can later receive acknowledged Ready and geometry without reconnecting

#### Scenario: Independent verification before cold launch
- **WHEN** valid hashing lasts longer than the processor allowance and is followed by slow contained startup while the consumer heartbeats
- **THEN** Verifying remains responsive and Preparing starts after successful hashes, charging all subsequent spawn and bootstrap time to its unchanged full allowance

#### Scenario: Stop races late suspended creation
- **WHEN** Stop retires a launch while process creation is outstanding and creation later returns
- **THEN** retirement and status access are not blocked by the creation state lock, the retired process never resumes or becomes Ready and cleanup verifies its owned tree empty before reporting Stopped

#### Scenario: Preparation expires before worker readiness
- **WHEN** supervisor or worker startup exceeds the declared preparation allowance despite valid consumer heartbeats or progress
- **THEN** mesh fails specifically for preparation, owned work drains and neither late startup nor a late readiness message can revive it

### Requirement: Packaged failures identify the expired budget and elapsed phases

Packaged mesh failures SHALL distinguish verification, preparation, initial-consumer, active-consumer and in-flight-frame expiry. Measurements SHALL include elapsed verification and preparation, consumer elapsed time with admission state, and the failure phase and timeout cause. Failure before Ready SHALL retain time already spent preparing; diagnostic fields SHALL NOT disclose credentials, author paths or raw hand data.

#### Scenario: Preparing fails before its first Ready
- **WHEN** startup fails or times out after spending time in Preparing without acknowledging readiness
- **THEN** failure measurements retain nonzero elapsed preparation and completed verification time rather than reporting preparation as unstarted, with phase and cause matching the failure

#### Scenario: Consumer and frame expiry remain separate
- **WHEN** the initial consumer allowance, admitted heartbeat allowance or in-flight frame allowance expires independently while other budgets remain valid
- **THEN** failure identifies that exact budget and its elapsed time without misattributing it to verification or preparation

#### Scenario: Failure snapshot remains stable
- **WHEN** status is read repeatedly or Stop drains work after a terminal failure
- **THEN** the recorded failure phase, cause and elapsed times remain attributable to the original failure rather than later cleanup time
