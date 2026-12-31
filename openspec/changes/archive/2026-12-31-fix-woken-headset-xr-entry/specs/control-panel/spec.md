## MODIFIED Requirements

### Requirement: The proximity sensor is handed back

Play SHALL hand the proximity sensor back to the headset once the app's page has loaded in Meta Browser, once XR Build Dev draws its first immersive frame or gives way to Meta Browser, at Stop, and after a failed start. When the headset cannot be reached then, the hand-back SHALL be sent at the next connect to the same headset or at the next panel start, never to a different headset and never clearing a hold another live panel owns.

#### Scenario: Hand-back unreachable

- **WHEN** the headset cannot be reached at Stop and a later Play connects to the same headset
- **THEN** the hand-back is sent then, and a different headset receives none

#### Scenario: Page never loads

- **WHEN** the browser accepts the launch and no page loads within 60 s
- **THEN** the sensor is handed back, no retry or fallback takes it again, and the run is otherwise untouched

#### Scenario: XR Build Dev enters XR on a woken headset

- **GIVEN** Play woke a sleeping headset and opened XR Build Dev
- **WHEN** its page loads and asks for XR
- **THEN** the sensor stays held until the first immersive frame, and is handed back then

#### Scenario: XR Build Dev gives way to Meta Browser

- **GIVEN** Play woke a sleeping headset and XR Build Dev's page loaded
- **WHEN** XR Build Dev cannot enter XR and Meta Browser opens the app instead
- **THEN** the sensor is handed back and Meta Browser opens without another put-on
