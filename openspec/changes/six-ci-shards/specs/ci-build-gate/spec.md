## MODIFIED Requirements

### Requirement: The Node suite runs in parallel jobs

CI SHALL run every control-panel test file once, in six shard jobs, and the other packages' tests in Node tests. The shard jobs SHALL run for a Node selection, as the Node tests job does. `CI required` SHALL fail when a selected shard job failed, was cancelled or was skipped.

#### Scenario: One shard fails
- **WHEN** a test in one control-panel shard fails on a ready pull request
- **THEN** the other shards still finish and `CI required` fails

#### Scenario: Shard job skipped although selected
- **WHEN** the Node selection is true but the shard job reports skipped
- **THEN** `CI required` fails and names the job
