# Source export delta

## MODIFIED Requirements

### Requirement: Exports carry the app's name and the Run settings

Source export SHALL keep `<App name>-<generation>.zip` and `<App name>.cmd`/`<App name>.sh`. It SHALL consume the current Run platform's admitted snapshot through the shared delivery projection, but remain a local portable source delivery, independent of Publish, package Embed and signing. The same rules SHALL apply to source requested by a packager.

#### Scenario: Export an app
- **WHEN** the person exports an app named Demo
- **THEN** the export is `Demo-<generation>.zip` with `Demo.cmd` and `Demo.sh`, and starts with the applicable admitted settings

#### Scenario: Native launch config and browser source
- **WHEN** an export needs a native host or its browser-only source is rebuilt
- **THEN** native config carries the supported provider selection, fullscreen, camera projection, display fallback, cursor and applicable portable runtime settings; browser HTML carries only supported web settings
- **AND** author sources stay unchanged and unsupported settings do not become paths, machine bindings or credentials in the archive

#### Scenario: Headset source is not the live publication
- **WHEN** Export or a Headset target stages source with controller input selected
- **THEN** staged HTML uses the admitted web input and app-owned mapping within supported source capabilities, retaining the simple-model substitution where source does not include realistic assets
- **AND** an export changes neither the live page nor the launcher and has no signing requirement
