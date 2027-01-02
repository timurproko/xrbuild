// The small set a pull request runs (test/voice-run.test.mjs), from clips committed in clips/ so it needs no synthesizer.
// `speech` and `typed` say whether the case passed when the set was last recorded: a case that passed must keep passing,
// and one that failed is a known fault, with its `cause`, that a fix turns into a pass (then change it here).
// `pnpm voice-run --render-quick` renders the clips again after a wording changes.
import { VARIANTS } from './voices.mjs';

export const QUICK_VARIANT = VARIANTS[0];

export const QUICK = [
  { id: 'en.reported-next', speech: 'pass', typed: 'pass' },
  { id: 'en.reported-card-style', speech: 'fail', typed: 'pass', cause: 'heard as "Cardstyle Festiv.", which matches no option' },
  { id: 'en.reported-city-gdynia', speech: 'fail', typed: 'fail', cause: 'Gdynia is heard as "G-Dinya", and the sentence does not fill a field that is not open' },
  { id: 'en.reported-biggest-size', speech: 'fail', typed: 'fail', cause: '"biggest" is not understood as the largest size' },
  { id: 'en.reported-quantity-10', speech: 'pass', typed: 'pass' },
  { id: 'en.reported-cancel-window', speech: 'pass', typed: 'pass' },
  { id: 'en.reported-step-three', speech: 'fail', typed: 'fail', cause: 'steps are not understood by number' },
  { id: 'en.gift.gift.bear.1', speech: 'pass', typed: 'pass' },
  { id: 'en.customize.color.blue.2', speech: 'pass', typed: 'pass' },
  { id: 'en.customize.decoration.off.1', speech: 'pass', typed: 'pass' },
  { id: 'en.card.message.dictate.1', speech: 'pass', typed: 'pass' },
  { id: 'en.sequence-close-together', speech: 'fail', typed: 'pass', cause: '"Blue." said alone is not heard, and the "Next." after it is dropped' },
  { id: 'en.form-delivery-sentence', speech: 'fail', typed: 'fail', cause: 'the sentence is cut into two turns inside "Gdynia", and several values in one sentence are not understood' },
];
