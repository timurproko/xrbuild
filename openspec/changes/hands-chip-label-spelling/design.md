## Context

`Panel.handsInUse` builds the Hands section's chips from each enabled plugin's runtime settings that declare `inUse`. While a run reports a matching status line, the chip shows that report; otherwise it puts the selected value into the `inUse` text. A select's value is the identifier saved in preferences, and its option label is what Settings shows.

## Goals / Non-Goals

**Goals:** Spell a selected backend the way its option label does before a run, without changing what is saved or sent to the run.

**Non-goals:** Change a reported chip, a label that words its value differently, or any plugin's manifest.

## Decisions

- **Take only the label's case.** The label, less a trailing note in parentheses such as "(default)", replaces the value when the two are equal ignoring case. A label that is a different word or version keeps the value, so no other chip changes.
- **The panel decides, not the plugin.** Plugins keep stable lower-case identifiers in saved preferences; changing them would orphan saved choices.
- **Lives in `panel.ts`.** `plugin-manager.ts` is a build recipe input, and this display rule does not change built output.

## Risks / Trade-offs

- A plugin whose label differs from its value only in case on purpose gets the label's spelling on the chip, which is the spelling Settings already shows.
