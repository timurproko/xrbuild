## MODIFIED Requirements

### Requirement: The wake check reports only what the run log shows

Check 15, `wake`, SHALL let the headset sleep and press Play over the cable without touching the headset. It SHALL credit Play with a wake only from one attempt in the log written before the check's own Stop: the first power reading read as asleep, an acknowledged put-on, an awake reading, one launch, an admitted page and the sensor's hand-back, in that order. Page admission, a manual Enter and a confirmed draw SHALL be reported on separate lines.

#### Scenario: Headset read as awake before Play

- **WHEN** the panel did not read the headset as asleep at its first power reading, which it takes after Play
- **THEN** the result says waking was not exercised rather than that Play woke the headset

#### Scenario: Put-on not acknowledged

- **WHEN** the headset did not acknowledge the put-on, even if an awake reading follows
- **THEN** the attempt is not qualified and the result says a wake cannot be credited to Play

#### Scenario: Hand-back caused by the check's Stop

- **WHEN** the sensor was handed back only after the check stopped the run
- **THEN** the attempt is not qualified and the result says the hand-back came from the check's Stop

#### Scenario: Page opened by a retry or fallback

- **WHEN** more than one launch came between the awake reading and the admitted page, or the sensor was handed back before any page
- **THEN** the attempt is not qualified and the result gives that reason

#### Scenario: Manual Enter in the headset browser

- **WHEN** the admitted page was the headset browser's page
- **THEN** the result reports the page admission, that Enter was needed by hand, and the draw on separate lines

#### Scenario: Cable run ends early

- **WHEN** the cable run ends before the panel confirms a draw
- **THEN** the check stops and its results so far give the attempt as not qualified, no admitted page, and survival as not measured

## ADDED Requirements

### Requirement: The wake check reports the survival wait without claiming a sleep

After the panel confirms a draw, check 15 SHALL wait a fixed time with the app open and report that wait, the run's phase and whether the page still renewed its frame lease. It SHALL NOT claim the headset slept again or that the app drew. A wearer's answer SHALL be kept apart from the panel's state and SHALL stay when the run ends afterwards. Survival SHALL be reported as not measured only when the run ended during the wait or the check stopped before it.

#### Scenario: Run still going after the wait

- **WHEN** the run is still going after the wait
- **THEN** the result gives the timed wait, the run's phase and the frame lease, says the check does not know whether the headset slept again, and gives the wearer's answer apart

#### Scenario: Run ends during the survival wait

- **WHEN** the run ends during the survival wait
- **THEN** the result says survival was not measured and about when the run ended

#### Scenario: Run ends after the observation

- **WHEN** the run ends after the survival observation and the wearer's answer
- **THEN** the result keeps the observation and the answer and adds that the run ended afterwards
