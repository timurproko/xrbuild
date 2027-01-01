## Context

A headset test asks with `ask(question, choices, display?)`, which resolves when the person answers in the Debug Tests
dialog on the PC. `nextReading` then read the page's run state every 100 ms for up to 3.5 s until a new controller
diagnostic arrived, and the test logged a numbered Measuring step first. The page reports its input counts when they
change and its controller diagnostic at most once a second while the headset tracks: frame, each hand and controller as
active, tracked only or absent, the controller models, the model's load state, whether the dot is on a control, and the
dot's distances from the aim and from its ray's tip.

Hands and Controllers' results listed each reading's counts and said matches the ticks unless an unticked input showed.
Nothing compared an answer with a reading. Live Pointer and Input printed each reading and failed only on a dot drawn
away from its ray's tip.

## Goals / Non-Goals

Read what the wearer does while the question asks it, and judge each answer by that, so a run cannot read as a pass on
readings taken after the wearer put the controller down. Keep the questions, their answers and older reports as they
are. Live Pointer and Input gets the same reading order; its answers are not judged, since most say when a change showed.

## Decisions

- `askWhileReading` starts reading when the question is asked, every 250 ms, four reads per diagnostic report, and once
  more when the answer arrives. It holds nothing after that. A read that finds the app away from its measured document,
  as with the Quest menu open, is passed over; only a read at the answer that finds the same fails the step, as the read
  after the answer did.
- The diagnostic the page had already reported when the question showed is older than the question and does not count.
  Input counts are the page's current state, so the first read's counts do.
- A reading keeps its counts and newest diagnostic at the answer, which keeps every older reader of a reading working,
  and adds `window` from `seenWhile`: reads, fresh diagnostics, distinct counts in order, each side's best state, models
  and load states in order seen, whether a dot was ever on a control, and the lowest and highest dot distances.
- Each answer names what it says was seen: Hands only and Hands raised a hand; Picked up a controller; Controller also
  worked a hand and a controller; On target, Offset, Sharp and Blurred a controller and a dot on a control, since the dot
  shows only where the ray meets a control. No dot, Neither and Could not tell say nothing seen and are not compared.
  Hands and controllers come from the input counts, the app's own; the dot from the diagnostic.
- Seen nowhere in the window while the page reported it is WRONG, a fault that fails the run. Not reported at all is
  unconfirmed, a gap that leaves the run incomplete, never a fault.
- A ticked input is judged across the step's windows: no hand drawn with Hands on, or no active controller with Controllers
  on, is WRONG. The unticked checks are unchanged.
- A reading without `window`, from an older run or the unattended console check, is judged from its one reading.
- The page's diagnostic reads the input whose ray meets a control, else the first with a ray, controllers before hands,
  so the wearer may point with either hand. Its format is unchanged, so older readers and reports still parse it.
- The dot's look question gets its own window, labelled `<style>: dot look`, so its answer is compared with its own time.
- The report projects `window` in its own words (`trackedControllers`, `effectiveControllerModels`, `modelLoads`) and
  keeps it null for a reading without one. An answer stays only in the report's question and answer.

## Risks / Trade-offs

- An answer given within about a second of its question may have no fresh diagnostic and reads unconfirmed.
- More reads of the panel's run state while a question is open: four a second, against ten a second for up to 3.5 s after
  each answer before.
