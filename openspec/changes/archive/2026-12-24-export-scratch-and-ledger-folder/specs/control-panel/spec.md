## ADDED Requirements

### Requirement: Cleanup ledger folder is private on a second drive

The cleanup ledger folder SHALL be created private to the current user wherever the selected home lives, including below the root of a second NTFS drive whose access list lets users modify but not take ownership. Restricting a new private folder SHALL NOT rewrite an owner that is already the current user.

#### Scenario: Home on a second NTFS drive

- **WHEN** staging recovery records kept folders under a home whose drive root lets users only modify
- **THEN** the ledger folder is created owned by and open only to the current user, and the outcomes are recorded without a warning
