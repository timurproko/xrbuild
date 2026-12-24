## ADDED Requirements

### Requirement: The leak gate finds the short name on its own

Package and source verification SHALL treat the build tool's short name on its own as a build-tool marker wherever a
build carries it as a name: as a string, key, member or camel-case word in text or in a binary's strings, and as a word
of a file or folder name. The same three letters inside another word, or among a binary's other bytes, SHALL NOT be a
marker.

#### Scenario: Configuration key in the host
- **WHEN** a staged host executable holds the short name as a NUL-terminated configuration key
- **THEN** the build fails with the build-tool marker finding and names the host file

#### Scenario: Export or type name in a library
- **WHEN** a staged library exports a camel-case name starting with the short name, or its type descriptors name such a type
- **THEN** the build fails with the build-tool marker finding and names that library

#### Scenario: Name in an app script
- **WHEN** a staged app script or settings file holds the short name as a string, a key or a member
- **THEN** the build fails with the build-tool marker finding and names that file

#### Scenario: Chance letters in a vendor library or minified code
- **WHEN** a staged vendor library holds the three letters among other bytes, or minified code names a variable with them
- **THEN** that occurrence alone is not a build-tool marker

### Requirement: Core binaries pass plugin settings under neutral names

The host and the provider session SHALL pass each plugin its executable, data and plugin folders, its debug image
setting and its view under the configuration key `host`. The native plugin SDK header SHALL tag each struct `App*`
behind its `Xrb*` typedef, so that a plugin binary's type names carry no build-tool name, with the ABI's layout, symbols
and version unchanged.

#### Scenario: Plugin reads its data folder
- **WHEN** the host starts a plugin
- **THEN** the plugin's configuration holds its data folder at `host.dataDir`

#### Scenario: Plugin built against the header
- **WHEN** a C++ plugin uses the SDK types in a lambda or `std::function`
- **THEN** its type descriptors name the `App*` tags and the package check finds no build-tool marker in them
