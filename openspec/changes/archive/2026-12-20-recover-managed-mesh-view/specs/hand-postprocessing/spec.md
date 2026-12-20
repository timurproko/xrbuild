## ADDED Requirements

### Requirement: Managed mesh view recovers from an idle frame gap

An active managed owner's mesh gateway SHALL remain available when its view stops sending frames. A stale view SHALL recover on a valid frame or Retry without changing the owner, credential or selected processor. Ending the owner SHALL still retire its gateway and credentials.

#### Scenario: Rendering resumes after a gap
- **WHEN** a managed app pauses mesh frames long enough to make its view stale and then resumes with a valid frame
- **THEN** the same gateway accepts the frame and the view returns to Ready

#### Scenario: Retry while the owner remains active
- **WHEN** Retry is requested for the active owner's stale view
- **THEN** the view leaves the stale failure without replacing its gateway or changing the selected processor

#### Scenario: Retry after owner retirement
- **WHEN** Retry names a gateway whose owner has ended
- **THEN** the request is rejected and the gateway and credentials remain retired
