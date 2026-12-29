## ADDED Requirements

### Requirement: Live Input gates hands and controllers

A page stamped for a Run SHALL ask its session for hand tracking and tracked sources (both optional) and attach controller events whatever Input it started with, and SHALL act on hands and controllers only as its live Input allows. This Run-only exception leaves a fixed Build or Publish page reading no controller it declared off.

#### Scenario: Hands on mid-session
- **WHEN** a Run page started with Hands off receives Hands on
- **THEN** a tracked hand becomes an input without a new session

#### Scenario: Press made while Controllers is off
- **WHEN** a controller trigger is pressed and released while Controllers is off, and Controllers is then turned on
- **THEN** that press does not click anything after Controllers turns on

#### Scenario: Input queued or held across Controllers off
- **WHEN** a tap is queued, or a button is held, as Controllers is turned off and back on
- **THEN** the queued tap does not click and the held button is not a new press until it is released, and a new press clicks

#### Scenario: Hands off releases a hold
- **WHEN** a hand holds a Slider and Hands is turned off
- **THEN** the hold ends on the next frame

#### Scenario: Fixed page reads no controller
- **WHEN** a Build or Publish page declares Controllers off
- **THEN** it reads no controller pose or gamepad
