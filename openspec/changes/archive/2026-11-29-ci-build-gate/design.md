# Design

## Job

A dedicated Windows job runs alongside the existing tests, including on drafts and docs-only pull requests, builds the public targets with fixture plugins that declare small payloads, and uploads gate reports as artifacts on failure. Parallel scheduling avoids adding the fixture duration to the end of the existing test lane. It needs no private workspace and no native device runtime; native payloads are fixture files.

## Coverage

- template app: desktop and source targets;
- one embedded project: desktop and source targets;
- negative fixtures: a planted marker, an absolute path and an undeclared file, each expected to fail.

## Out of scope

Station and headset targets, which need private or user-provisioned tools; their packagers run the same gates locally.
