# Delivery prerequisites

Build freezes the effective app/provider/profile and committed hand choices once. A selected plugin can declare a bounded data-only graph in `xrb-delivery.json` at its source root. This references existing version 2 payload manifests instead of introducing a second file-inventory format. Build never installs, downloads or evaluates plugin code to resolve it.

```json
{
  "version": 1,
  "nodes": [
    { "id": "terms", "label": "Tracker notices", "kind": "notice", "payload": "notices.json", "redistributable": true },
    { "id": "models", "label": "Current models", "kind": "payload", "payload": "models.json", "notices": ["terms"], "redistributable": true,
      "when": { "hand": true, "settings": { "profile": "current" } } },
    { "id": "driver", "label": "Camera driver", "kind": "external", "check": "Compatible camera driver", "guidance": "Install the supported camera driver", "when": { "hand": true } }
  ]
}
```

A payload manifest is `{ "version": 2, "files": [{ "from": "bin", "include": ["models/current.bin"], "redistributable": true }] }`. `payload` is a contained relative JSON path; `to` optionally prefixes its destinations. Selected provider graphs must also include their DLL. Model, configuration, selected rig-calibration and notice files are independent prerequisites; missing any required item blocks output. No author config-folder lookup is a substitute for a portable snapshot.

Node IDs become origin-qualified identities such as `workspace:tracker/models`. `requires` and `notices` accept local node IDs or explicit origin-qualified references to other selected owners. Notice references must resolve to notice nodes. Graphs have at most 128 nodes per owner, 512 total, 64 edges per list and depth 64; cycles, unknown owners/fields/versions, collisions and excessive bounds fail. A declaration/payload JSON is at most 64 KiB. Existing plugin payload compatibility retains warnings and ordinary filename restrictions when no graph is supplied.

`when` supports only `hand`, `mesh`, `contexts` (embedded, online, desktop-export), and up to eight exact `settings` comparisons. Provider comparisons use the frozen effective provider configuration. No scripts, dynamic expressions or environment discovery are allowed. All eligible nodes are roots; dependencies cannot contradict their own conditions. Unselected payload storage is never inspected or prepared. Filesystem paths and credentials are not labels/checks/guidance; these are bounded plain display text.

Every selected software node needs `redistributable: true`; every payload entry must also explicitly approve redistribution. Non-notice payloads require notice references. A receipt proves consistency, not legal rights. External device/driver checks and setup guidance remain destination requirements, not a claim that the build machine certifies another machine.

## Provisional portable-hand boundaries

These two isolated preflight checks are current product defaults, not architecture constraints:

- Enabled correction on a Hand package/native export fails with the selected correction identity and guidance to choose correction Off explicitly. Portable correction snapshots are not yet supported; no silent raw-input substitution.
- Embed off plus an enabled mesh fails with guidance to enable Embed or explicitly choose mesh None/off. No large unused runtime or remote-origin mesh gateway is created.

No-Hand builds ignore unused hand choices. Disabled layers are not active. Web preview/publication exclusions are unchanged. Desktop-native source resolution is an embedded context independent of the saved package Embed checkbox. Rebuildable source still has its documented development tool requirements; an offline built-app native export launcher is a separate consumer step.

Graphs and selected payloads are rechecked through staging. Errors name the qualified prerequisite, failed condition and explicit preparation/rebuild recovery; prior published output is untouched. No private integration is made distributable simply by this core contract.
