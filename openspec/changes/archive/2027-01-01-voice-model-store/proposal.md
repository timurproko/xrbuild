## Why

Voice Assistant needs a shared, verified download and portable packages so that managed apps can run without fetching models on each device.

## What changes

- Pin the commands and speech files and their runtimes, verify downloads, and show their prerequisite in the App card.
- Serve verified files to managed runs and refuse Run and Build when required files are absent or damaged.
- Include only the selected files and their notices in embedded packages; published pages continue to use public hosts.

## Capabilities

### Modified capabilities
- `voice-assistant`: Workspace model storage, managed serving, admission and offline packaging.
- `build-pipeline`: Exact reviewed upstream path findings for pinned voice assets and Unicode-range path detection.

## Impact

The control panel, Voice Assistant workers, package staging, documentation and model-file notices change. Launcher does not opt into Voice Assistant.
