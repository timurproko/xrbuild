# Proposal

## Why

Voice Assistant lost or merged short commands said one after another with little quiet between them, and it often heard
short Russian sentences as Ukrainian, or refused speech in a chosen language as a language that is not turned on (for
example Russian heard as Slovak). People had to repeat a command several times. The request that asked for this work
approved this plan; it holds no choice the request leaves open.

## What Changes

- Sentences said one after another with a third of a second of quiet before each and about two seconds after each end as
  one turn each, in English, Russian, Ukrainian, Polish and German, without making a single command slower to act and
  without splitting a sentence at a natural pause.
- On automatic, each sentence is recognised in the likeliest of the chosen languages, and the language of the sentences
  before it weighs strongly: moving away needs clear evidence, more on a short sentence, and more again between Russian
  and Ukrainian.
- A fixed Spoken language recognises every sentence in that language and never refuses it for sounding like another.
- Speech is refused only when it is clearly in none of the chosen languages, and is then answered "not understood" in the person's language, with no language named.
- The speech tests say their sentences as people do (0.3 s of quiet before, 2.2 s after), and every recorded sentence of
  every language, short commands most of them, is under the accuracy bar.

## Capabilities

### Modified Capabilities

- `voice-assistant`: sentences close together, the language of each sentence and when speech is refused.

## Impact

`embedded/projects/core/voice-assistant`: the speech controller and language rules (`src/speech`), the speech tests and
their helpers (`test/speech-input.test.mjs`, `test/speech`). No setting, file format or recorded clip changes.
