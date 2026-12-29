## ADDED Requirements

### Requirement: Live Input gates hands and controllers

A page stamped for a Run SHALL ask its session for hand tracking as an optional feature and attach controller events whatever Input it started with, and SHALL act on hands and controllers only as its live Input allows. This is the Run-only exception to the rule that a page declaring controllers false reads none: a fixed Build or Publish page still reads no controller. A press that starts while Controllers is off SHALL be ignored when it happens, and turning Hands off SHALL release what a hand holds at once.

#### Scenario: Hands on mid-session
- **WHEN** a Run page started with Hands off receives Hands on
- **THEN** a tracked hand becomes an input without a new session

#### Scenario: Press made while Controllers is off
- **WHEN** a controller trigger is pressed and released while Controllers is off, and Controllers is then turned on
- **THEN** that press does not click anything after Controllers turns on

#### Scenario: Hands off releases a hold
- **WHEN** a hand holds a Slider and Hands is turned off
- **THEN** the hold ends on the next frame

#### Scenario: Fixed page reads no controller
- **WHEN** a Build or Publish page declares Controllers off
- **THEN** it reads no controller pose or gamepad
