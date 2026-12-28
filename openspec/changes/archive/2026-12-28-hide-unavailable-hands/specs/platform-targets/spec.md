## ADDED Requirements

### Requirement: Hand input is left out where it cannot run

A saved Hand input whose tracker cannot run on the platform SHALL stay saved but hidden. A managed Run SHALL start without hand input and say why once in its log, using no other tracker. Publish, Build and Export keep their own Hand rules.

#### Scenario: Hand tracker is missing or disabled
- **WHEN** the selected Hand tracker is missing or disabled
- **THEN** Run starts without hand input and its log names the reason once; it uses no other tracker, and Publish still refuses

## MODIFIED Requirements

### Requirement: Unavailable Run choices remain selected

An explicit unavailable display, monitor, input, tracker or other applicable selection SHALL stay saved and selected, with `<name> (not available)` shown where it is chosen. It SHALL NOT change preset matching or silently run with a substitute. Run SHALL refuse with a specific reason until the selection is available or deliberately changed, without a fallback confirmation path. A saved Hand input is left out where it cannot run instead.

#### Scenario: Provider is disabled or absent
- **WHEN** a Desktop preset still selects an unavailable display
- **THEN** Run is blocked with the display reason; it does not select Desktop or another display, even on a direct request

#### Scenario: Monitor disappeared
- **WHEN** the selected local monitor is no longer present
- **THEN** the dropdown retains the unavailable choice and Run does not use a different monitor or coerce the choice to index zero

#### Scenario: Browser unsupported Hand provider
- **WHEN** Browser still selects Hand but the selected provider does not support Browser
- **THEN** Input does not list Hands, and Run starts without hand input with one log line saying the tracker does not run in the browser

#### Scenario: Replacement or restored capability
- **WHEN** the person chooses a different valid value, or the original capability returns unchanged
- **THEN** matching uses the normalized saved intent; replacing the value does not overwrite the old preset, and a restored capability does not require saving the same preset again
