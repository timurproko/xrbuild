## MODIFIED Requirements

### Requirement: Leak gate

The build SHALL fail for an undeclared or changed file, any absolute author-machine path, or a non-app build-tool marker in a name, text, source map or binary string, including the host image. Only a plugin DLL's deprecated `xrb_*` filename, module name and C ABI exports SHALL pass, each reported in job output. Blocking findings SHALL name the staged path and reason and leave output unchanged.

#### Scenario: Author path in app output
- **WHEN** a staged app file contains an absolute author-machine path, with or without app branding
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker outside app output
- **WHEN** a staged non-app file contains a build-tool marker outside the reviewed plugin ABI exception
- **THEN** the build fails, names that file, and leaves the output folder unchanged

#### Scenario: Marker in the host image
- **WHEN** the staged host executable contains a build-tool marker
- **THEN** the build fails and names the host file; there is no host exception

#### Scenario: Deprecated plugin DLL name
- **WHEN** a package stages a plugin DLL named `xrb_*.dll` with the old exports and no other marker
- **THEN** the build succeeds and job output names the DLL as a deprecated name

## ADDED Requirements

### Requirement: Neutral runtime binary names

Core-built plugins SHALL be `app_*.dll` files exporting `app_plugin_query` and `app_*_create`, and the host SHALL be built as `app-host.exe` with neutral process object names, window class, environment variables, page messages and debug file name. The host SHALL load `app_*` plugins first and accept `xrb_*` ones only as a deprecated fallback. A packaged host SHALL keep its logs and cache in its own app folder.

#### Scenario: Packaging with core plugins

- **WHEN** a Desktop package is built with a core plugin
- **THEN** it stages `app_*.dll` and a host whose strings name neither the build tool nor its old file names, and the strict gate passes

#### Scenario: A plugin not yet rebuilt

- **GIVEN** a plugin folder holds only an `xrb_*.dll` with the old exports
- **WHEN** the host starts
- **THEN** it loads that plugin and reports the deprecated name

#### Scenario: Host built before the rename

- **GIVEN** a machine whose managed host runtime was built as `xrb-host.exe`
- **WHEN** the panel checks the host
- **THEN** it asks for Rebuild, and Rebuild produces `app-host.exe`
