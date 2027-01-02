# Design

- The workshop keeps its state in a ref-backed store so a handler sees the value a sentence set a moment earlier: "teddy bear and continue" picks the gift and then moves on.
- Gifts, the greeting card, the shipping label and the completion are drawn in code (three.js shapes and canvas textures); no file is downloaded.
- The board scales to the part of the panel the window shows and reserves room for the headset Keyboard under the voice pill when it shows.
- Continue stays pressable; with nothing chosen it says what is missing instead of being disabled, so the voice command and the press agree.
- The spoken check uses recorded sentences in all five languages through the real recogniser and the commands rules; the model is replaced by an empty answer so the speech, not the model, is tested. A sentence is spoken after a lead of silence so the recogniser does not merge it into the last one.
