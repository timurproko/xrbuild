## Context

The package build dialog draws its running title through the shared progress-title formatter, which adds the pipeline stage as a step of four after the title text.

## Goals / Non-Goals

**Goals:** The running title reads Building, like Starting and Updating.

**Non-goals:** Change the step count, the subtitle, the log, or the finished, failed, queued, source export or package setup titles.

## Decisions

- Change the running title text and the dialog's initial title to Building. The formatter keeps adding the step count.

## Risks / Trade-offs

- None: no saved value or route reads the title.

## Validation

Capture the package build dialog in its archive stage before and after. The package progress browser test checks Building (1/4), Building (2/4) and Building (4/4) through a build.
