# Spec Delta

## ADDED Requirements

### Requirement: Apps may use AI during a run from XR Build

`@app/runtime` SHALL offer `ai.available()`, `ai.chat()` and `ai.image()`, reaching the panel over the run link. Outside a run started from XR Build, `ai.available()` SHALL be false with a reason.

#### Scenario: Outside a managed run
- **WHEN** a page without the run link asks `ai.available()`
- **THEN** it answers false with a reason and no request is made

### Requirement: Each app's AI use is off by default and limited

Allow AI, provider, model, tokens per call and calls per minute SHALL be kept on this PC outside presets, manifests and packages, with Allow AI off. The panel SHALL refuse calls over the limits, cancel calls when the run stops and count usage without keeping prompts.

#### Scenario: Allow AI off
- **WHEN** an app calls `ai.chat()` while Allow AI is off
- **THEN** the call is refused and no provider is contacted

#### Scenario: Run stops during a call
- **WHEN** the run stops while a call is running
- **THEN** the provider call is cancelled
