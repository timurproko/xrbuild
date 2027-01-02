// The small set a pull request runs (test/voice-run.test.mjs), from clips committed in clips/ so it needs no synthesizer.
// `speech` and `typed` say whether the case passed when the set was last recorded: a case that passed must keep passing,
// and one that failed is a known fault that a fix turns into a pass (then change it here). `pnpm voice-run --render-quick`
// renders the clips again after a wording changes.
import { VARIANTS } from './voices.mjs';

export const QUICK_VARIANT = VARIANTS[0];

export const QUICK = [
  { id: 'en.captain-next', speech: 'pass', typed: 'pass' },
  { id: 'en.captain-card-style', speech: 'fail', typed: 'pass' },
  { id: 'en.captain-city-gdynia', speech: 'fail', typed: 'fail' },
  { id: 'en.captain-biggest-size', speech: 'fail', typed: 'fail' },
  { id: 'en.captain-quantity-10', speech: 'pass', typed: 'pass' },
  { id: 'en.captain-cancel-window', speech: 'pass', typed: 'pass' },
  { id: 'en.captain-step-three', speech: 'fail', typed: 'fail' },
  { id: 'en.gift.gift.bear.1', speech: 'pass', typed: 'pass' },
  { id: 'en.customize.color.blue.2', speech: 'pass', typed: 'pass' },
  { id: 'en.customize.decoration.off.1', speech: 'pass', typed: 'pass' },
  { id: 'en.card.message.dictate.1', speech: 'pass', typed: 'pass' },
  { id: 'en.sequence-close-together', speech: 'fail', typed: 'pass' },
  { id: 'en.form-delivery-sentence', speech: 'fail', typed: 'fail' },
];
