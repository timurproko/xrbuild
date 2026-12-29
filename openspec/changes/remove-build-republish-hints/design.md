## Context

The Build form combines package controls, publication status and settings-update hints. The requested change removes the latter without changing the publication guard.

## Decisions

Remove the hint from the package model and form rather than hiding a platform-specific variant. The unpublished notice remains independent of the removed guidance. Published and Embedded packages retain their existing settings behavior.
