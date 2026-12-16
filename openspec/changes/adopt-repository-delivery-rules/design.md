## Context

The shared reusable delivery workflow already handles both auto-merge state events. The repository caller tracks the shared workflow at `main` but does not yet forward these events.

## Goals / Non-Goals

- Forward both auto-merge events without removing any existing events or changing workflow permissions, credentials, or jobs.
- Match the shared managed agent instruction templates.
- Do not add a repository policy manifest, change repository settings, or modify the separate workspace.

## Decisions

1. Extend `pull_request_target.types` in the existing delivery caller and pin the extended list in the CI policy test. App CI retains its own triggers.
2. Regenerate managed instructions with `delivery instructions --apply` and inspect the resulting diff. The command owns the managed files.

## Rollout

This prerequisite can land independently. Keep the separate policy opt-in draft until this caller is on the default branch and the maintainer has turned off **Allow auto-merge**. The enable event detects arming; it cannot stop a merge already underway.
