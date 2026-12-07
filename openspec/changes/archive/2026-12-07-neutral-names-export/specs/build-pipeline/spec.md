## MODIFIED Requirements

### Requirement: Leak gate

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string. The host image and plugin DLLs SHALL have no branding exception: Build SHALL apply the same marker rule to them as source export. Blocking findings SHALL name the staged path and reason and leave output unchanged.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker in the host image
- **WHEN** the staged host executable contains any build-tool marker, including a former compatibility name
- **THEN** the build fails and names the host file

#### Scenario: Deprecated plugin DLL name
- **WHEN** a package stages a plugin DLL named `xrb_*.dll` or exporting an `xrb_*` entry point
- **THEN** the build fails, names that DLL, and leaves the output folder unchanged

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
