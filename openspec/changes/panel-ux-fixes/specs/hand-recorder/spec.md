## ADDED Requirements

### Requirement: A Hands take is named after its app

A take the Recorder saves from a running app SHALL be named after that app, the same name the app's photos take, on
Browser, Desktop, Station and Headset. A take recorded without an app SHALL keep the name Untitled take. A take saved
before this SHALL keep the name it was saved with, since it does not record its app. A name the person types SHALL
replace it as any rename does.

#### Scenario: Take in a running app
- **WHEN** a person records Hands while the app Sample runs in Browser
- **THEN** the saved take is named Sample on its card and in the viewer's title

#### Scenario: Take saved before
- **WHEN** the drawer lists a take saved as Untitled take before takes were named after their app
- **THEN** it still shows Untitled take, and its file is not rewritten

## REMOVED Requirements

### Requirement: Recordings tells the person once that the headset keeps a copy in their Meta account

**Reason**: The note is not wanted; Recordings shows no message about the headset's media sync.

**Migration**: None. Photos, Copy, Save and Delete are unchanged, and the headset's media sync is no longer read.
