// HELD OUT. Tuning recognition, the commands model, its prompt or the rules must never read this file or the per-case
// lines of its results: its score is the check that a change helps on sentences nobody fitted it to. Only its summary
// line may be quoted. Same shape as en.mjs, different words and values.

export default {
  samples: { To: 'Maria', From: 'Tom', Message: 'Merry Christmas', 'Recipient name': 'Piotr Kowalski', 'Street address': '5 Long Street', City: 'Sopot', 'Postal code': '81-701', Country: 'Germany', other: 'Willow' },
  ordinals: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  button: ['{label}, please.'],
  choice: ['I want {option}.', 'Change the {label} to {option}.'],
  number: {
    set: ['Make the {label} {value}.'],
    max: ['The {label} as big as it goes.'],
    min: ['The {label} as small as possible.'],
    up: ['A bit more {label}.'],
    down: ['A little less {label}.'],
    outside: ['{label} {value}, please.'],
  },
  toggle: { on: ['Add the {label}.'], off: ['No {label}.'] },
  text: {
    open: ['Go to the {label} field.'],
    fill: ['Put {sample} as the {label}.'],
    fillFor: { To: ['This card goes to {sample}.'], From: ['Sign it {sample}.'], Message: ['Write {sample} on the card.'] },
    dictate: ['{sample}'],
    leave: ['Finished.'],
    next: ['Next box.'],
    written: ['Tell them to go back soon.'],
    command: [{ text: 'Go back.', step: -1, press: 'back' }],
  },
  step: { name: ['Take me to {step}.'], number: ['The {ordinal} step.'], closed: ['Open {step}.'] },
  ordinary: ['Could you wait a second?', 'That looks really nice.'],

  cases: [
    { id: 'form-delivery-sentence', group: 'form', form: true, scene: 'delivery', say: ['Deliver it to Piotr Kowalski at 5 Long Street in Sopot, Germany.'], expect: { values: { 'recipient-name': 'Piotr Kowalski', 'street-address': '5 Long Street', city: 'Sopot', country: 'Germany' } } },
    { id: 'form-card-sentence', group: 'form', form: true, scene: 'card', say: ['To Maria from Tom, and write merry Christmas.'], expect: { values: { to: 'Maria', from: 'Tom', message: 'merry Christmas' } } },
    { id: 'form-customize-sentence', group: 'form', form: true, scene: 'customize', say: ['Green, size 3, striped ribbon and wrapping paper please.'], expect: { values: { color: 'green', size: 3, ribbon: 'striped', packaging: 'paper' } } },
    { id: 'form-correction', group: 'form', form: true, scene: 'delivery', say: ['The country is Poland, sorry, I mean Germany.'], expect: { values: { country: 'Germany' } } },
    { id: 'sequence-review', group: 'sequence', scene: 'review', say: ['Three of them.', 'Confirm.', 'No, cancel.'], do: [['quantity', 'set', 3], ['confirm-order', 'activate'], ['order-cancel', 'activate']] },
  ],
};
