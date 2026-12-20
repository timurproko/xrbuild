## ADDED Requirements

### Requirement: Ordered snapshot of a live observation frontier

A capable raw observation stream SHALL expose an optional bounded frontier established in the native publication order. The receipt SHALL be tied to the same observation epoch and request, identify the accepted publication sequence, and follow all records through that sequence. It SHALL NOT alter, pause or stop provider acquisition.

#### Scenario: Frontier with queued publications
- **WHEN** an observer requests a frontier while the live provider has observations queued
- **THEN** the receipt follows the matching accepted publications and gaps without making the provider callback wait on the observer

#### Scenario: Frontier unavailable or lost
- **WHEN** the current epoch cannot provide a verifiable receipt within the bound or observation loss invalidates it
- **THEN** the observer cannot report a successful frontier or transfer it to another epoch
