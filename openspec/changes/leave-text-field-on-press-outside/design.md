## Context

A UI Kit text field holds the selection (`focusedTextField()`); `TextField.blur(source)` leaves it and emits `close`,
which hides the headset keyboard and clears Voice Assistant's focus, so the pill stops saying "Writing in …". Esc, Done,
the next field and the voice command "Done" already end there. A press the Interactor gives to no target reached no
one, and a press on another control told the field nothing.

## Goals / Non-Goals

**Goals:**

- A press outside the selected field leaves it, for every input and on Browser, Desktop and Quest, in the UI Kit input
  layer so every app gets it.
- One way out: `TextField.blur(source)`, used by presses, keys, Done and voice alike.

**Non-Goals:**

- Speech still being recognized when the press lands. It belongs to the field it was spoken into or is dropped; the
  speech controller that decides it is being rewritten separately, so that part follows it.

## Decisions

- **The Interactor reports presses.** `Interactor.onPress(listener)` hears each press with its source, the target it
  took (or none) and its ray. A mouse, controller or hand ray reports from `rayDown`; a hand poke reports when it
  begins. A grab-only ray that takes nothing is not a press.
- **A fingertip through the glass is a touch on nothing.** The glass is the panel plane (z = 0 in panel metres) on
  Desktop 3D displays and the Quest panel, and boards sit behind it, so a free fingertip that crosses it is a press. Its
  ray runs along the finger from a few centimetres behind the tip.
- **The field decides what is outside.** While selected it listens to presses. A press whose target is the field or
  part of an object kept for it, or a target-less press whose ray first meets one of those, keeps it; any other press
  calls `blur` with the press's source. The press is reported before the target starts, so another control still does
  its action and another field takes the focus from the left one.
- **Keepers are registered.** `keepTextFocus(object)` marks parts that type into a field; the Keyboard and the voice
  pill use it. Only keepers in the field's own scene count.

## Risks / Trade-offs

- A press anywhere on the panel now leaves a field, including a grab on a grab target; that is the asked behaviour.
- A press that takes no target is matched against the first surface of the field or a keeper along its ray, not the
  whole scene, whose hands and cursor lie on that ray too; a plain mesh with no control drawn over a field does not
  hide it. A dialog over a field takes the press with its own blocker, so the field is left.
- How a hand poke and a controller press feel on a real headset is seen only there; automated input covers the paths.
