// How people say things in English, as data: the wordings every declared control is said in, the values said into text
// fields, sentences that must do nothing, and cases written by hand. A wording names `{label}` (the control's label),
// `{option}`, `{value}`, `{sample}`, `{step}`, `{number}` or `{ordinal}`; `text.fillFor` gives a field's own wordings by its label. Tuning may read this file; it must never read
// en.held-out.mjs, whose score says whether a change helps on sentences nobody fitted it to.
//
// A hand-written case: `scene` it starts on, `setup` values set and a field focused through the handlers a click calls,
// `say` the turns (a string, or `{ text, gap, expect }` where `text` may be a list of strings and `{ pause }` seconds, and
// `gap` is the silence before the next turn), `do` what the same request does by click ([control, action, value]), and
// `expect` the scene, focus or values it must end with. `form: true` scores how many of the expected values got filled.

export default {
  samples: { To: 'Anna', From: 'Ben', Message: 'Happy birthday', 'Recipient name': 'Anna Nowak', 'Street address': '12 Oak Street', City: 'Gdynia', 'Postal code': '81-300', Country: 'Poland', other: 'Maple' },
  ordinals: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  button: ['{label}.', 'Press {label}.'],
  choice: ['{option}.', 'Make the {label} {option}.'],
  number: {
    set: ['Set the {label} to {value}.', '{label} {value}.'],
    max: ['The biggest {label}.', 'Maximum {label}.'],
    min: ['The smallest {label}.'],
    up: ['Increase the {label}.'],
    down: ['Decrease the {label}.'],
    outside: ['Set the {label} to {value}.'],
  },
  toggle: { on: ['Turn on the {label}.'], off: ['Turn off the {label}.'] },
  text: {
    open: ['Open the {label} field.', '{label}.'],
    fill: ['The {label} is {sample}.'],
    // Fields whose label reads badly in the sentence above, said as people say them.
    fillFor: { To: ['It is for {sample}.'], From: ['It is from {sample}.'], Message: ['The message says {sample}.'] },
    dictate: ['{sample}.'],
    leave: ['Done.'],
    next: ['Next field.'],
    // Said into a selected field: a sentence with command words is written. One that is only a command moves `step`
    // fields (back -1, on +1), and from the field at that end presses `press`.
    written: ["Let's continue."],
    command: [{ text: 'Back.', step: -1, press: 'back' }],
  },
  step: { name: ['Go to {step}.', 'Back to {step}.'], number: ['Go to step {number}.', 'Step number {number}.'], closed: ['Go to {step}.'] },
  ordinary: ['What a lovely day.', 'Hmm, let me think about it.', 'I am not sure yet.'],

  cases: [
    // Sentences the app got wrong in hand testing on 2027-01-02.
    { id: 'reported-next', group: 'reported', scene: 'customize', say: ['Next.'], do: [['continue', 'activate']] },
    { id: 'reported-card-style', group: 'reported', scene: 'card', say: ['Card style festive.'], do: [['card-style', 'choose', 'festive']] },
    { id: 'reported-city-gdynia', group: 'reported', scene: 'delivery', say: ['The city of Gdynia.'], do: [['city', 'fill', 'Gdynia']] },
    { id: 'reported-biggest-size', group: 'reported', scene: 'customize', say: ['The biggest size.'], do: [['size', 'set', 10]] },
    { id: 'reported-quantity-10', group: 'reported', scene: 'review', say: ['Quantity 10.'], do: [['quantity', 'set', 10]] },
    { id: 'reported-cancel-window', group: 'reported', scene: 'review-dialog', say: ['Cancel.'], do: [['order-cancel', 'activate']] },
    { id: 'reported-step-three', group: 'reported', scene: 'review', say: ['Step number three.'], do: [['steps-card', 'activate']] },

    // Free speech that fills the forms.
    { id: 'form-delivery-sentence', group: 'form', form: true, scene: 'delivery', say: ['Send it to Anna Nowak, 12 Oak Street, Gdynia, Poland.'], expect: { values: { 'recipient-name': 'Anna Nowak', 'street-address': '12 Oak Street', city: 'Gdynia', country: 'Poland' } } },
    { id: 'form-delivery-pause', group: 'form', form: true, scene: 'delivery', say: [{ text: ['Send it to Anna Nowak', { pause: 1 }, 'in Gdynia, Poland.'] }], expect: { values: { 'recipient-name': 'Anna Nowak', city: 'Gdynia', country: 'Poland' } } },
    { id: 'form-card-sentence', group: 'form', form: true, scene: 'card', say: ["It's for Anna, from Ben, and the message is happy birthday."], expect: { values: { to: 'Anna', from: 'Ben', message: 'happy birthday' } } },
    { id: 'form-customize-sentence', group: 'form', form: true, scene: 'customize', say: ["I'd like a blue one, size 8, with a gold ribbon, in a bag."], expect: { values: { color: 'blue', size: 8, ribbon: 'gold', packaging: 'bag' } } },
    { id: 'form-filler', group: 'form', form: true, scene: 'delivery', say: ['Um, the city is, uh, Gdynia.'], expect: { values: { city: 'Gdynia' } } },
    { id: 'form-correction', group: 'form', form: true, scene: 'delivery', say: ['The city is Gdansk, no, sorry, Gdynia.'], expect: { values: { city: 'Gdynia' } } },
    { id: 'form-postal-code', group: 'form', form: true, scene: 'delivery', say: ['The postal code is 81-300.'], expect: { values: { 'postal-code': '81-300' } } },
    { id: 'form-text-and-command', group: 'form', scene: 'delivery', setup: { values: { 'recipient-name': 'Anna Nowak', 'street-address': '12 Oak Street', 'postal-code': '81-300', country: 'Poland' } }, say: ['The city is Gdynia, and continue.'], expect: { scene: 'review' } },

    // Several commands in a row: apart, close together, and into a field and out again.
    { id: 'sequence-customize', group: 'sequence', scene: 'customize', say: ['Make it blue.', 'Set the size to 8.', 'Turn off the decoration.'], do: [['color', 'choose', 'blue'], ['size', 'set', 8], ['decoration', 'toggle', false]] },
    { id: 'sequence-close-together', group: 'sequence', scene: 'customize', say: [{ text: 'Blue.', gap: 0.6 }, 'Next.'], do: [['color', 'choose', 'blue'], ['continue', 'activate']] },
    { id: 'sequence-field-and-back', group: 'sequence', scene: 'card', say: ['Open the message field.', 'Happy birthday.', 'Done.', 'Card style minimal.'], do: [['message', 'open'], ['message', 'fill', 'Happy birthday'], ['message', 'close'], ['card-style', 'choose', 'minimal']] },

    // A whole order by voice, from the gift to the placed order; `form` scores how much of it got done.
    { id: 'order-by-voice', group: 'order', form: true, scene: 'gift', say: [
      { text: "I'd like the teddy bear.", expect: { values: { gift: 'bear' } } },
      { text: 'Next.', expect: { scene: 'customize' } },
      { text: 'Make it blue.', expect: { values: { color: 'blue' } } },
      { text: 'Continue.', expect: { scene: 'card' } },
      { text: "It's for Anna, from Ben.", expect: { values: { to: 'Anna', from: 'Ben' } } },
      { text: 'Continue.', expect: { scene: 'delivery' } },
      { text: 'Send it to Anna Nowak, 12 Oak Street, Gdynia, 81-300, Poland.', expect: { values: { 'recipient-name': 'Anna Nowak', 'street-address': '12 Oak Street', city: 'Gdynia', 'postal-code': '81-300', country: 'Poland' } } },
      { text: 'Continue.', expect: { scene: 'review' } },
      { text: 'Two of them.', expect: { values: { quantity: 2 } } },
      { text: 'Confirm the order.', expect: { scene: 'review-dialog' } },
      { text: 'Place the order.', expect: { scene: 'done' } },
    ] },
  ],
};
