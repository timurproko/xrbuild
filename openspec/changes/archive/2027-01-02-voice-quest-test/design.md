## Context

The Gift Workshop has only run on a desktop. The test must measure it on a Quest 2 in at most five minutes, with nobody wearing the headset for the automatic part.

## Decisions

- The app asks the panel at startup whether a test wants a measurement. Only then it feeds recorded clips through a scripted microphone, samples frame times and reports each reading to a scoped panel route. An app no test asked reports nothing.
- The test polls the panel for readings, keeps the Quest awake over the cable and hands back afterwards. Readings are shown as a name and a value.
- Frame times are compared with 13.9 ms; reply times, load times and memory carry no bar. The test reports and never fails for a number.
- The wait for a first drawn frame is capped at 60 s. If the page has reported by then the run goes on without frame times and logs that no frames were drawn; if the page never loaded the run ends at once with that reason.

## Validation

Unit tests cover the measurement (with and without frames), the reading messages, the Prerequisites rows, the report route and the capped launch wait. The run on a Quest is a separate follow-up task.

## Risks

Free memory is the Quest's, not the models' own. The test has not run on a headset yet.
