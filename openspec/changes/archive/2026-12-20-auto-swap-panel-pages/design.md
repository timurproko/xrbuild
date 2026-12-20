## Context

The development watcher already signals changed browser files to the page's existing event stream. Quiet restart supplies a shared reload label and view handoff.

## Goals / Non-Goals

Automatically replace a stale document only when no dialog, menu, job start or pointer drag is in progress. Do not restart the server or add module hot replacement.

## Decisions

Reuse the quiet-restart page handoff and preserve the existing stylesheet swap. Wait for interaction to become idle before beginning the handoff. Keep server freshness and restart behavior independent.

## Risks / Trade-offs

A delayed page swap must not interrupt interaction or lose typed text. Browser tests exercise the real watcher and server identity.
