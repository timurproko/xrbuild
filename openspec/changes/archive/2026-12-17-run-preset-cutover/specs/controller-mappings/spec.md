# Controller mappings delta

## MODIFIED Requirements

### Requirement: WebXR outputs carry the resolved mapping

Compatible WebXR previews, staged built pages, publications and source exports SHALL carry the app's independently resolved controller mapping, id, name and content revision. A mapping SHALL NOT be embedded as a portable Run preset value. Host app pages SHALL NOT be stamped. Stamping SHALL be idempotent and safe; delivery logs SHALL identify the schema and warn about undeclared actions.

#### Scenario: Package carries the mapping
- **WHEN** a Headset Build is prepared for an app using a user schema
- **THEN** its staged WebXR page and requested source include the applicable mapping, id, name and revision
- **AND** the installed launcher runs only its live published page, whose mapping changes only by Publish, not by building the launcher

#### Scenario: Name with markup
- **WHEN** a schema's name contains `</script>`
- **THEN** the stamped page still parses and the name reads back unchanged

#### Scenario: Undeclared app action
- **WHEN** a schema binds `fire` and the app does not declare `fire`
- **THEN** the build succeeds, keeps the binding and logs a warning naming the input and `fire`

#### Scenario: Mapping edited after admission
- **WHEN** either controller is edited under the same schema id after an operation is admitted
- **THEN** the operation stamps both sides and the content revision it resolved at admission; a later Publish can deliver the new revision at the same route
