## Why

Once a text field is selected, nothing but Esc, Done or voice leaves it: a press on the empty panel, on a preview or
beside the panel does nothing. The field keeps its outline, the headset keyboard stays open and Voice Assistant keeps
writing every sentence into the field, so the person cannot give a command until they find the way out.

## What Changes

- A press outside a selected text field leaves it, the same as Esc or Done: the outline goes, the headset keyboard
  closes and the text stays. Outside is the empty panel, anything on it that is not a control, and the space around it.
- A press on another control leaves the field and does that control's action in the same press; a press on another
  field moves to it. The field itself, its clear button, the headset keyboard and the voice pill are not outside.
- Mouse, touch, controller ray, hand ray and hand poke all count. A fingertip pushed through the glass where no
  control is counts as a press outside.
- The interaction core reports each press to listeners, with what it landed on. UI Kit gives `keepTextFocus(object)`
  for parts that type into a field, which the keyboard and the voice pill use.
- Voice Assistant hears the field's leaving through the field's close, so the pill goes back to listening for commands.

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: A text field is left by a press outside it.
- `voice-assistant`: The voice pill keeps the field it writes into, and a press outside it ends writing.

## Impact

`packages/runtime` (interaction core, UI Kit text field, keyboard and control), the Voice Assistant pill, and their tests.
Every app that uses UI Kit text fields gets the behaviour without changes.

## Approval

The maintainer's request for this work approved this plan; it holds no real choice.
