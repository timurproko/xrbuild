## Context

The shared planner reads the `ci-footprints` artifact of the newest finished scheduled or dispatched run on `main`, passing over cancelled runs. A test file the map does not name always runs, and a changed source file no recorded test loads runs the job's whole set. Each control-panel, Node and embedded group uploads its footprint part from the shared record step even when its tests fail.

## Decisions

- **Both full-run events record.** Every recording input (the footprints flag, the served-modules runner wrapper and the browser-modules file) reads the same condition: the event is `schedule` or `workflow_dispatch`. This is the shared wiring example's condition; a dispatch on another branch also records, and the planner never reads it.
- **The merge needs the plan, not passing tests.** The merge job needs the plan and the three test jobs and runs when the run is not cancelled and the plan succeeded. A failing group still uploaded its part, so the map stays whole. A group that uploaded no part leaves its files out, and the planner then runs those files and the whole set for a change only they load, so a partial map plans more tests, never fewer. A failed plan ran no test job, so there is nothing to merge.
- **Not cancelled, rather than always.** The planner passes over a cancelled run's map, so a cancelled run merges none.

## Risks and open items

- The recording paths run only in scheduled and dispatched runs, so the first such run after merge proves them; its merge job should pass and upload `ci-footprints`, and the next pull request's plan should name that run.
