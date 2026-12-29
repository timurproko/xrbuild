## Approach

Persist one optional domain with app metadata. Resolve it and the stable package identity at Build and freeze a versioned contract distinct from legacy `dataFolder` in Windows Desktop and station host configuration. The native host reads and validates the contract before choosing data and log directories. Resolve the appropriate known folder directly rather than deriving LocalLow from environment variables.

New contracts do not invoke legacy adoption. They start clean at the selected destination, reject path escapes and unsafe ancestors, and use an ownership marker to avoid claiming foreign data. A bare host uses the reserved unassigned Host identity; existing package contracts retain their old resolution and migration behavior. Explicit panel overrides remain authoritative.

Installed capture must identify the launched executable and the exact selected storage root, then attest only a fresh log belonging to that launch. It must not substitute a log from a previous root or a panel run. The existing saved shared-folder configuration is retained for legacy readers but is not applied to new Windows builds.

## Validation

Exercise persistence and serialization, both package namespaces, standalone host and overrides, unsafe and foreign paths, legacy compatibility, untouched old data, and fresh-log attribution. An isolated cold then warm installed-package hardware check follows CI through Debug Tests after its build is available. The separately owned hardware baseline package and cache are not used.
