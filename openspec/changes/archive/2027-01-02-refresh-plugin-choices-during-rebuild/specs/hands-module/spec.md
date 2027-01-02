## ADDED Requirements

### Requirement: Skeleton provider waits for a rebuild

When the chosen Skeleton provider is missing or unavailable in a provider list read while a Rebuild or Update ran, Skeleton provider SHALL keep that choice, disabled and reading Refreshing, until the providers are read again after the rebuild. It SHALL label the choice unavailable or missing only once no rebuild runs, and SHALL NOT save another provider meanwhile.

#### Scenario: Chosen tracker rebuilt
- **WHEN** plugins rebuild and the chosen tracker's provider reads as missing or unavailable meanwhile
- **THEN** Skeleton provider is disabled and reads Refreshing, and once the rebuild has ended it shows the tracker again, or labels it unavailable when it still cannot run
