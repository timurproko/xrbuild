## Why

A running Debug test showed Running and its step count, such as Step 2 of 3, inside the text block with the current
question, so the whole test's progress read as part of that one question. Nothing showed how far the person was inside a
step that asks several questions, such as the five of Hand appearance or the twenty of Live Pointer. The header's Next
and Stop test buttons were also smaller than the answer buttons below them.

## What Changes

- Running and the step count move directly under the dialog's title, since they count the whole test's steps.
- A row of small dots above the instruction shows the current step's substeps: each question, or instruction the
  person acts on, as done, current or still to come, with a screen-reader text such as Part 2 of 4. A step with one
  substep and preparation show no dots, and the relaunch question leaves them as they were.
- Each test lists its steps' substeps in `tools/pc-checks`, from the tables its runner loops over. The engine follows
  the step's questions and instructions through that list and the control panel keeps the reached position in the run,
  so a page refresh keeps it. The row never grows or moves back, except that a relaunch turns back the dots of the
  substeps it runs again.
- Next and Stop test use the answers' large button. A long title wraps beside them, and in a narrow dialog they move
  under the title.
- The design system gains a step-dots component, shown in the Design gallery.

## Impact

Affects the Debug module's test dialog, the design system, the PC checks engine and each Debug test's substep list,
the control panel's run state, and the Debug module and PC checks specs. The tests' own questions, answers, logs and
reports are unchanged.
