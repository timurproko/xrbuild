## MODIFIED Requirements

### Requirement: A package keeps its data in a shared folder

A new Windows package SHALL freeze its checked per-app storage identity and explicit domain assignment in its host configuration. The host SHALL resolve the appropriate Windows known folder before opening its log. Existing packages SHALL retain their frozen `dataFolder` behavior.

#### Scenario: Blank setting
- **WHEN** a new package is built without an assigned domain
- **THEN** its configuration selects the Local AppData Apps namespace and its stable package ID

#### Scenario: Unsafe name
- **WHEN** a domain or package ID could escape its root or name a Windows device
- **THEN** Build and native startup refuse it instead of selecting another root

### Requirement: Moving an app's earlier data never loses it

A legacy package with a frozen shared-folder contract SHALL retain its existing migration behavior. A package with the new storage contract SHALL NOT migrate or reuse data from any earlier root.

#### Scenario: Earlier folder
- **WHEN** a legacy package with saved choices starts with a shared folder for the first time
- **THEN** the choices are in the shared folder and the earlier folder is gone

#### Scenario: Conflict or failed move
- **WHEN** the legacy shared folder already holds the app, or its rename fails
- **THEN** both folders keep their files, and a failed move keeps the legacy app on its earlier folder

#### Scenario: New storage contract
- **WHEN** an earlier folder exists and a new package starts with its frozen storage identity
- **THEN** the earlier folder remains untouched and the package uses only its selected root
