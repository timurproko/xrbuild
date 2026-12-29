## Approach

Persist one optional domain with app metadata. Resolve it and the stable package identity at Build and freeze a versioned contract distinct from legacy `dataFolder` in Windows Desktop and station host configuration. The native host reads and validates the contract before choosing data and log directories. Resolve the appropriate known folder directly rather than deriving LocalLow from environment variables.

New contracts do not move or copy a legacy root. They reuse an unassigned app's selected existing root when it contains host cache or logs, or an assigned app's selected Unity root when it contains `Player.log`, and claim an empty destination or repair an interrupted marker in an otherwise claimable destination. They reject mismatched markers, other unmarked data, path escapes and unsafe ancestors. A bare host uses the reserved unassigned Host identity and never adopts an existing host-data folder; existing package contracts retain their old resolution and migration behavior. Explicit panel overrides remain authoritative.

Installed capture must identify the launched executable and the exact selected storage root, then attest only a fresh log belonging to that launch. It must not substitute a log from a previous root or a panel run. The existing saved shared-folder configuration is retained for legacy readers but is not applied to new Windows builds.

## Validation

Exercise persistence and serialization, both package namespaces, standalone host and overrides, unsafe and foreign paths, same-root upgrades, legacy compatibility, untouched other roots, and fresh-log attribution. An isolated cold then warm installed-package hardware check follows CI through Debug Tests after its build is available. The separately owned hardware baseline package and cache are not used.
