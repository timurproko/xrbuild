## Context

Older core versions ignore unknown top-level plugin manifest fields, as used by `advancedSettings`, but validate each existing runtime setting field strictly. Putting a new switch in that list, even without a condition, would advertise an option the old packager cannot deliver. Adding `fallback: false` to the default delivery node's predicate would also exclude it on the frozen revision, where the key is absent.

## Goals / Non-Goals

- Keep the same plugin manifest loadable under both generations and keep the baseline graph valid on its own.
- Reuse the current runtime control, strict visibility comparison and full settings save path. Do not change the UI layout or apply visibility to execution values.
- Keep the existing graph predicates, permissions, containment and verification. Do not change missing-versus-false matching or duplicate a whole graph to replace one payload.
- Keep the frozen public revision and downstream Station discovery assertion intact. No downstream adoption, private assets, device runs or native ABI changes.

## Decisions

Both declarations are optional top-level keys in `xrb-plugin.json`:

```json
{
  "conditionalSettings": [
    { "key": "fallback", "label": "Use standard fallback", "type": "boolean", "default": false,
      "section": "Tracking", "shownWhen": { "key": "engine", "equals": "accelerated" } }
  ],
  "deliveryVariants": {
    "accelerated-runtime": [
      { "when": { "settings": { "fallback": true } }, "payload": "package/with-fallback.json",
        "runtime": { "id": "engine-payload", "generation": "accelerated-with-fallback-v1", "program": "app_tracker.dll" } }
    ]
  }
}
```

- `conditionalSettings` is a list of ordinary runtime setting definitions with required `shownWhen`. Leave those fields out of `settings` and `panel.settings`. Current core validates the list in the same runtime schema, including the combined bounds, unique keys, and schema-valid controller values. The controller must be in ordinary `settings`. Insert added fields immediately after their controller, in declaration order, in the controller's existing section; an explicit `section` must match that run. Ordinary controls and Advanced keep their places. Core retains the field's value when hidden. The original inline condition remains supported for plugins that do not need old-core discovery.
- In `xrb-delivery.json`, keep the `accelerated-runtime` node with its strict default payload and original predicate (`engine: accelerated` in this example). Do not require the opt-in key there. Eligibility still comes from the original node; a retained `true` value in another engine does not make the node eligible.
- `deliveryVariants` maps a local `payload` or `runtime` node ID to a bounded list of alternatives. Each alternative has a nonempty `when.settings` map of exact scalar comparisons and a contained v2 `payload` reference. A `runtime` node alternative supplies its full `runtime` descriptor; a `payload` node alternative cannot supply one. Other node properties and checks are inherited, including node identity, predicate, notices, prerequisites, destination and redistribution approval. An absent value never matches `false` or `true`.
- One qualifying provider snapshot can match at most one alternative for a node; no match uses the original. If eligible snapshots for the same owner disagree about that node, refuse Build rather than choosing an order or combining the payloads. Graph nodes without variants retain their existing union behavior. Reject invalid or unknown declarations rather than quietly using a different payload.
- Resolve variants before runtime or dependency preparation and reuse the selector for final resolution; previously excluded storage remains unvisited. Recheck the selection declaration, chosen payload and its verified members through staging. No silent fallback when the selected payload or generation fails its checks.

## Verification

- Read and exercise the real loader, discovery and delivery resolver from the unchanged public legacy revision, using the same manifest and generic fixture as current core. Assert discovery with no fallback field and exact default inventory, even with a newer saved opt-in preference present.
- Test current core with the default, matching off, matching on, and nonmatching engine with a retained on preference. Assert exact payload membership; also cover invalid declarations, conflicting matches, and selected prep inputs. Check the existing Settings and Plugins controls by saving through the browser, switching away and back.
- Run changed tests on hosted CI first. Exercise negative controls to prove the new regression checks reject the former failure. The private Station discovery assertion remains in its existing lane.
