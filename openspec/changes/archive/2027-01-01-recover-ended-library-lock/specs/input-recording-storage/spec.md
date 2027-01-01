## ADDED Requirements

### Requirement: A library lock left by an ended process

The library lock SHALL name the take its operation is on and the process and computer that hold it. Explicit recovery of that take SHALL release a lock whose holder is on this computer and has ended, after removing the metadata copy that holder staged for the take, and SHALL then return the take, publishing it if it was not yet published. Recovery SHALL NOT take over any other lock.

#### Scenario: A process ends inside Save's metadata stage
- **WHEN** a process ends while it holds the library lock in Save, before or after the take's staged metadata is linked into place
- **THEN** every operation that takes the lock reports the library busy until explicit recovery of that take releases it, and recovery leaves no staged metadata copy, publishes the take once and lets the library be edited again

#### Scenario: A lock recovery cannot release
- **WHEN** the library lock is live, held from another computer, left by another take's operation, empty or unreadable
- **THEN** recovery refuses with the reason and leaves the lock, the staged metadata and the take as they are
