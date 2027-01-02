// What the run needs to know of the Gift Workshop beyond what it declares: the order of its screens and the buttons that
// move between them. Everything else (controls, labels, options, ranges, fields) is read from the live app.
import { STEP_SCENES } from '../../src/test-app/spec.ts';

export const APP = {
  /** Every screen a case can start on: the six steps, and the order question over Review. */
  scenes: [...STEP_SCENES.slice(0, 5), 'review-dialog', 'done'],
  /** The step bar's buttons. */
  stepBar: /^steps-/,
  next: 'continue',
  /** Review opens the order question, whose confirm leads to Done. */
  ask: { from: 'review', press: 'confirm-order', to: 'review-dialog' },
  confirm: { from: 'review-dialog', press: 'order-place-order', to: 'done' },
  /** The action that puts every choice back and returns to the first step. */
  reset: 'start_over',
};
