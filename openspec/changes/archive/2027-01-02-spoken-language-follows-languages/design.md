## Context

Library settings are plain declarations the panel draws without library-specific code. Voice Assistant's Spoken language has to follow Languages, and the panel must not name Voice Assistant to do it.

## Goals / Non-Goals

Offer a choice's options from a several-of sibling's current value, in the App card, in what a running app reads and in the saved settings. Language detection itself is not changed here.

## Decisions

- `optionsFrom` lives on a choice and names a several-of sibling. Options the sibling does not declare stay offered, so Detect automatically remains.
- The default must be such an always-offered option, so a value the sibling drops can always fall back to it. Declarations that break this are invalid.
- Saved values that no longer fit are not refused: an older app.json stays valid and reads as the default. A Languages change writes the fallback in the same save.
- The App card cannot load the runtime, so it keeps a small copy of the rule; a test checks both answer alike.

## Risks / Trade-offs

Only a choice following a several-of is supported; chains are impossible because a several-of cannot follow another setting.
