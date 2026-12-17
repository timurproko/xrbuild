## MODIFIED Requirements

### Requirement: Neutral runtime binary names

Core-built plugins SHALL be `app_*.dll` files exporting `app_plugin_query` and `app_*_create`, and the host SHALL be built as `app-host.exe` with neutral process object names, window class, environment variables, page messages, page globals, mesh headers and debug file name. The host SHALL load only `app_*` plugins and SHALL read only `app.json`. A packaged host SHALL keep its logs and cache in its own app folder.

#### Scenario: Packaging with core plugins

- **WHEN** a Desktop package is built with a core plugin
- **THEN** it stages `app_*.dll` and a host whose strings name neither the build tool nor its old file names, and the strict gate passes

#### Scenario: A plugin not yet rebuilt

- **GIVEN** a plugin folder holds only an `xrb_*.dll` with the old exports
- **WHEN** the host starts
- **THEN** it does not load that plugin, and the provider is reported as unavailable

#### Scenario: Host built before the rename

- **GIVEN** a machine whose managed host runtime was built before the current host runtime version
- **WHEN** the panel checks the host
- **THEN** it asks for Rebuild, and Rebuild produces `app-host.exe` without any former compatibility name

#### Scenario: Package configuration name

- **GIVEN** a package folder holds `xrb-app.json` and no `app.json`
- **WHEN** its host starts
- **THEN** it does not read `xrb-app.json` and starts with the default configuration

#### Scenario: Core test-built plugin fixture

- **GIVEN** a core test lane builds an ABI test input plugin for the provider worker
- **WHEN** the worker scans that plugin's folder for the selected binary
- **THEN** the fixture is named `app_*.dll`, the catalog finds it, and the test exercises the real provider path
