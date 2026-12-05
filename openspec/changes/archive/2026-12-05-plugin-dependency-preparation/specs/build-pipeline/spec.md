## ADDED Requirements

### Requirement: Declared plugin dependencies are prepared before resolving

Before a package job resolves, Build SHALL check every declared dependency projected by the payload of a plugin the app uses against its pins. A missing or mismatched dependency SHALL be prepared in the same job through the declaring plugin's `delivery-dependency-setup` export and checked against its pins again. Without that export, Build SHALL refuse before resolving, naming the dependency, its plugin and the next step.

#### Scenario: Dependency missing and the plugin prepares it
- **WHEN** an app's package needs a plugin dependency that is not present and the plugin declares a dependency preparation
- **THEN** Build logs that it prepares the dependency, runs the plugin's preparation, checks every pinned file and continues to resolve

#### Scenario: Dependency missing and no preparation declared
- **WHEN** an app's package needs a plugin dependency that is not present and the plugin declares no preparation
- **THEN** Build stops before resolving with a message naming the dependency, its plugin and the documented step, not a missing-path error

#### Scenario: Prepared files do not match the pins
- **WHEN** the plugin's preparation finishes but a pinned file is missing or differs
- **THEN** Build fails naming the first mismatching file, and nothing is staged

#### Scenario: Unused plugin
- **WHEN** a plugin with a missing dependency is not used by the app being packaged
- **THEN** Build neither checks nor prepares that dependency
