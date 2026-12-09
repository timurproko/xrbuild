# azure-publisher Specification

## Purpose

The bundled Azure publisher plugin: off by default, it signs in with the user's own Azure account through the Azure command-line tool, publishes WebXR apps and retained versioned releases to the static website of an existing storage account, and protects concurrent writers and the previously live app.

## Requirements

### Requirement: Azure publisher is bundled and off by default

The product SHALL bundle an Azure publisher plugin that is disabled until the user enables it in Settings. While disabled it SHALL add no Publisher entry, start no process and contact no service. It SHALL ship no account, site, key or default destination. The plugin switch alone SHALL enable the publisher: the plugin SHALL have no separate publisher switch.

#### Scenario: Fresh installation
- **WHEN** a user opens the Publish tab without enabling the plugin
- **THEN** the Publisher list contains no Azure entry

#### Scenario: Enabled
- **WHEN** the user enables the plugin in Settings
- **THEN** an Azure entry appears in the Publisher list of WebXR apps

#### Scenario: One switch
- **WHEN** the user opens the Azure plugin's settings
- **THEN** the account and destination settings show below the plugin switch with no second Azure switch, and turning the plugin off removes the Azure entry from the Publisher list

### Requirement: Sign-in uses the user's own Azure account

The plugin SHALL sign in through the Azure command-line tool's interactive browser login and SHALL obtain access tokens from that tool per operation. It SHALL NOT read, store or log a password, token or key.

#### Scenario: Signed in
- **WHEN** the user completes the browser login
- **THEN** Settings shows the account name and the destination choices become available

#### Scenario: Sign-in expired
- **WHEN** an operation finds the sign-in expired
- **THEN** it fails before changing anything and the publisher reports that sign-in is needed

### Requirement: The command-line tool is an installable prerequisite

While the Azure command-line tool is missing, the plugin SHALL report setup as required and SHALL install it only when the user chooses Install, through the system package manager with one fixed package and fixed arguments. It SHALL NOT accept a command, package, address or argument from the browser and SHALL NOT request a reboot.

#### Scenario: Tool missing
- **WHEN** the plugin is enabled on a computer without the tool
- **THEN** Settings shows Install with the Prerequisite chip and nothing is downloaded or installed

#### Scenario: Install succeeds
- **WHEN** the user chooses Install and the tool is then found
- **THEN** the prerequisite disappears and the account row offers Sign in

#### Scenario: No package manager
- **WHEN** the system package manager is unavailable
- **THEN** setup is blocked with the reason and no Install action is offered

### Requirement: Destination is chosen from the account's existing resources

Settings SHALL offer the signed-in account's subscriptions and, for the chosen one, its storage accounts. The plugin SHALL use one existing storage account per workspace and SHALL NOT create a subscription, resource group or storage account. It SHALL enable static website hosting only on an explicit user action.

#### Scenario: Choosing a storage account
- **WHEN** the user picks a subscription and then a storage account
- **THEN** Settings shows the resulting site address and the publisher becomes configured

#### Scenario: Website hosting disabled
- **WHEN** the chosen storage account has static website hosting off
- **THEN** Settings says so and offers to enable it, and publishing stays unavailable until it is enabled

#### Scenario: No write access
- **WHEN** the account cannot write blobs to the chosen storage account
- **THEN** Settings names the data role to request and the publisher stays not configured

### Requirement: Apps are published at owned routes

The plugin SHALL publish an app at `<origin>/<prefix>/<slug>/`, own each route by stable publication ID in a site inventory, and refuse a slug owned by another publication. It SHALL leave every unrelated route and file in the site untouched and SHALL report success only after the public address serves the new app.

#### Scenario: First publish
- **WHEN** a configured user publishes an app with a free slug
- **THEN** the app is served at its route and status reports it published after public verification

#### Scenario: Slug owned by another app
- **WHEN** the chosen slug belongs to a different publication
- **THEN** validation fails with a field error and nothing is written

#### Scenario: Unpublish
- **WHEN** the user unpublishes an app
- **THEN** only that app's live route is removed and its retained releases and other apps remain

### Requirement: Versioned releases are retained and immutable

The plugin SHALL implement the complete release capability: catalog, publish, activate and delete. Each release SHALL keep its exact bytes under a publisher-issued ID with its version, digest and creation time. Publish SHALL refuse a version not above the highest retained one and a retained version with different bytes. Catalog reads SHALL NOT write.

#### Scenario: Publishing a new version
- **WHEN** the user publishes a higher version
- **THEN** the release is retained, becomes live and earlier releases stay listed

#### Scenario: Activating an earlier release
- **WHEN** the user activates a retained release
- **THEN** its exact retained bytes are served at the route without a rebuild

#### Scenario: Deleting a release
- **WHEN** the user deletes a retained release that is neither live nor requested
- **THEN** that release and its archive are removed and the live route is unchanged

#### Scenario: Deleting the live release
- **WHEN** a delete names the live release
- **THEN** it is refused and nothing changes

### Requirement: Concurrent writers never overwrite each other

Every mutating operation SHALL be serialized per site and committed only if the inventory is unchanged since it was read. An operation carrying a stale revision SHALL be refused before any change. The plugin SHALL NOT force past another writer's lock.

#### Scenario: Stale revision
- **WHEN** another publish of the same app completed after the panel read the catalog
- **THEN** the operation is refused, the catalog is refreshed and the live app is unchanged

#### Scenario: Another writer holds the lock
- **WHEN** a second operation starts while one is in progress
- **THEN** it waits for a bounded time and then fails without writing

### Requirement: A failed publish leaves the previous app live

When publication fails after files at the live route changed, the plugin SHALL restore the previously live release and verify it, or remove the route when none existed. During a successful publish the entry document SHALL be replaced last, and files the new release lacks SHALL be removed only after verification.

#### Scenario: Verification fails
- **WHEN** the public address does not serve the new app within the timeout
- **THEN** the previous release is restored, the job fails and status does not claim the new version

#### Scenario: Upload interrupted
- **WHEN** uploading the release archive fails
- **THEN** the live route was not touched and the incomplete archive is not listed as a release

### Requirement: Published content is browser files only

The plugin SHALL publish only the verified build output and SHALL reject links, path traversal, credentials, private files and excluded source maps. Entry documents SHALL be served without caching and content-hashed files with a long lifetime. Settings SHALL state that everything published is public.

#### Scenario: Unsafe file in the build
- **WHEN** the build output contains a link or a credential file
- **THEN** publication is refused before any upload
