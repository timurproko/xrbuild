## ADDED Requirements

### Requirement: Live Input gates hands and controllers

A page stamped for a Run SHALL ask its session for hand tracking as an optional feature and attach controller events whatever Input it started with, and SHALL read hands and controllers each frame only as its live Input value allows. Turning an input on SHALL start it in the same session and turning it off SHALL release what it holds.

#### Scenario: Hands on mid-session
- **WHEN** a Run page started with Hands off receives Hands on
- **THEN** a tracked hand becomes an input without a new session

#### Scenario: Controllers off then on
- **WHEN** a controller trigger is pressed and released while Controllers is off, and Controllers is then turned on
- **THEN** that press does not click anything after Controllers turns on
