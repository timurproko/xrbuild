## ADDED Requirements

### Requirement: Voice Assistant on Quest 2 is one short headset test

Debug Tests SHALL offer a headset test, Voice Assistant on Quest 2, that takes at most five minutes from Play. Its Prerequisites SHALL list the test copy of the app, Voice Assistant's model files and, last, the connected Quest, and nothing SHALL be built or installed after Play. It SHALL have an automatic step that runs with nobody wearing the headset and a spoken step.

#### Scenario: The model files are missing
- **WHEN** some of Voice Assistant's model files are not on the PC
- **THEN** the Prerequisites row says how many are missing and that App > Models downloads them, and Play stays unavailable

#### Scenario: The wearer does not start the spoken step
- **WHEN** the wearer answers that they are not ready
- **THEN** the log says the spoken step did not start and keeps every automatic number

### Requirement: The test reports its numbers and never blocks

The automatic step SHALL record the Gift Workshop's load times, memory, model device, frame times and reply times, and the spoken step SHALL record what the wearer said and what ran. The test SHALL report them and SHALL NOT fail for a number over its budget.

#### Scenario: Every number of the automatic step
- **WHEN** the automatic step ends
- **THEN** the log holds the load time of the speech models and of FunctionGemma, page memory after load, the device the model ran on, frame time median and 95th percentile idle, while listening and while the model reads a sentence, the time from the end of a recorded clip to its result in English, Russian, Ukrainian, Polish and German, and the Quest's free memory before, after load and after the app closes

#### Scenario: The headset draws no frames
- **WHEN** nobody wears the Quest and the app draws no frames
- **THEN** the log says within a few seconds that no frames were drawn, the frame times are left out, and the load, memory and reply readings still come

#### Scenario: The page never loads
- **WHEN** nobody wears the Quest and the page has not loaded 60 seconds after the launch
- **THEN** the run ends at once and says the page did not load

#### Scenario: A number over its budget
- **WHEN** a frame time is above 13.9 ms
- **THEN** its log line says it is over the 72 Hz budget and the run is not failed, and reply times carry no budget

#### Scenario: Messages while it runs
- **WHEN** a reading arrives while the test runs
- **THEN** the message is its name and its value, such as "Frame time idle median: 11.2 ms"

#### Scenario: No test asked
- **WHEN** Voice Assistant runs in any other way
- **THEN** it reports no reading and shows no measurement prompt
