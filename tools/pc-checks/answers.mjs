// How a Debug Test asks (docs/pc-checks.md, "Writing a Debug Test"): a question is worded so that Yes answers it with the
// expected result, and its buttons are Yes and No. Other, with its "What did you see?" field, is offered only where a real
// outcome fits neither and the panel cannot read it by itself, and the place states why.
export const YES = 'Yes', NO = 'No', OTHER = 'Other';
/** The buttons of a question: Yes and No. */
export const YES_NO = Object.freeze([YES, NO]);

/**
 * The buttons of a question that also offers Other. `reason` says which outcome fits neither Yes nor No and why the panel
 * cannot read it; a question without one is refused, so no place offers Other by habit.
 */
export function yesNoOther(reason) {
  if (typeof reason !== 'string' || reason.trim().length < 20) throw new Error('A question that offers Other states, in a sentence, which outcome fits neither Yes nor No and why the panel cannot read it.');
  return Object.freeze(Object.assign([YES, NO, OTHER], { otherBecause: reason.trim() }));
}

/** Throws for buttons a question may not have. Run by every ask, so a test cannot show a question that breaks the rule. */
export function checkChoices(question, choices) {
  const names = Array.isArray(choices) ? choices.join(', ') : String(choices);
  if (!Array.isArray(choices) || choices[0] !== YES || choices[1] !== NO || choices.length > 3) throw new Error(`"${question}" has the buttons ${names}: a question has Yes and No, and Other only with a stated reason.`);
  if (choices.length === 3 && (choices[2] !== OTHER || !choices.otherBecause)) throw new Error(`"${question}" has Other without a stated reason: use yesNoOther(reason).`);
  return choices;
}

/** Whether an answer is the expected one. Older runs saved named answers; only Yes was ever the expected one. */
export const isYes = answer => typeof answer === 'string' && /^yes\b/i.test(answer.trim());
