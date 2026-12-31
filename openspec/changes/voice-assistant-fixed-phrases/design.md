# Design

## Context

The first piece measured the commands model at 21% on 120 phrases and 10% on 60 unseen phrases, equal to a full-precision reference run, so the limit is the model. A rule path was measured as a trial and chosen.

## Decisions

- **Rules first, model second.** The rules read one clause at a time and return calls in the model's own call format, so the same validator, executor and undo apply. If any clause is not understood the whole sentence goes to the model; the rules never guess.
- **Names come from the app.** Control labels and aliases, option labels and aliases, and action aliases are matched as the start of a word (a name of six letters or more also inside a word, for German compounds). Words for on, off, bigger, smaller, undo and numbers are shared by every app.
- **Ambiguity is the check's.** A value several controls offer, said alone, becomes a call without a control, and the validator asks which one.
- **Runtime checked at load.** The runtime files are fetched from a public package host and refused unless their SHA-256 matches the release the app was tested with.

## Risks

The rules cover the commands written for the test app; another app gains them by declaring aliases. The model remains the fallback for everything else.
