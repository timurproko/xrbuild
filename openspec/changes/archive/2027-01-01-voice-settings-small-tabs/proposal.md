## Why

Voice Assistant's App card held 14 settings in one list. Grouping them into small tabs makes each view short, and voice is always on in this app, so its switch goes.

## What changes

- Voice Assistant's settings sit in four small tabs: General, Audio, Performance and Debug, ending with the Models row in Performance.
- The Voice switch is removed; a saved Voice value in an app.json is ignored and still opens.
- The Models row shows no label once every file is present; switches share a column two at a time.
- The library is named Voice Assistant, so an app that uses it shows it under VOICE ASSISTANT; the app itself keeps APP.

## Capabilities

### Modified capabilities
- `voice-assistant`: Grouped settings and the library's name.

## Impact

Voice Assistant's library declaration and app.json, the App card's drawing of its library and Models row, and component value validation.
