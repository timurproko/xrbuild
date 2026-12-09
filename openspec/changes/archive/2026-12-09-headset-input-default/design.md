## Context

Hand policy for a run or package comes from `effectiveSelection` (`panel.ts`), which calls `resolveHandInput` with
the app's logical inputs and its Hands preset. For a headset package the context is `webxr`: an app without Hand
resolves to `off`, and a preset naming a native provider is skipped with a notice (`hands-state.ts`). The resolved
policy is stamped into the page as `__APP_HAND_POLICY__` (`hand-policy-document.ts`), and `enterXR` asks for
`hand-tracking` only when that policy is `webxr` (`runtime/src/index.ts`). Publication uses the same selection with
the `webxr` context.

## Goals / Non-Goals

**Goals:** a headset build of any app, including a fresh one, receives WebXR hands with no provider choice; the author
can turn hands or controllers off for the headset; host targets behave exactly as before.

**Non-Goals:** reading controllers, rays, buttons or thumbsticks (task `controller-input`, in `webxr.ts` and the
`Interactor`); packaging changes for the Embed WebView; changing browser previews of host apps.

## Decisions

### D1. One app setting for the headset: `headset: { hands?: boolean, controllers?: boolean }`

Unset fields mean `true`. Only `false` is stored by the panel, so existing apps need no migration. It lives next to
`target`, not in `inputs`: the headset inputs are not providers and do not exist on host targets, and `inputs` stays
the host Input list. The field is personal app configuration, like `inputs`, and is listed with it in
`embedded-source-refresh.ts`. Validation rejects a non-object or non-boolean values.

Alternative considered: adding `controller` to `inputs`. Rejected: it would appear in host Input lists and in
`logicalInputs` normalization, where any unknown name is read as Hand.

### D2. Headset resolution ignores the Input list and the Hands preset

`resolveHeadsetInput(m, registry)` returns policy `webxr` with source `core/webxr` when `headset.hands !== false`,
else `off`. `effectiveSelection` uses it whenever `buildTargetOf(m) === 'webxr'`, so headset packages and the
publication of a headset app agree. It does not write or pin the Hands preset: the workspace's provider choice stays
as it is for host runs. The preset's hand profile (size, offset) is still stamped.

This replaces, for headset targets only, the rule that a browser context never selects WebXR silently. The headset
is the one context where WebXR hands are the system's own input.

### D3. Stamp the controllers setting with the hand policy

`handPolicyDocument` gains an optional `xr` argument and writes `globalThis.__APP_XR_INPUTS__ = { hands, controllers }`
inside the same bounded marker. Only headset packages and publications of headset apps pass it. The runtime reads it
through `headsetInputs()` in `hand-source.ts`, which returns `{ hands, controllers }` (both `true` when the stamp is
absent but the policy is `webxr`). `enterXR` keeps one rule: request the optional `hand-tracking` feature when the
hand policy is `webxr`. Controllers need no session feature; `controllers` is exposed for the controller-input work.

### D4. Build tab checkboxes

The headset Build tab gets Hands and Controllers checkboxes under the platform settings, both checked when unset.
Unchecking writes `false`; checking removes the field.

## Risks / Trade-offs

- An author who relied on a headset build *without* hands now gets hands. Mitigation: the Hands checkbox turns them
  off, and Quest users expect hands.
- The controllers checkbox has no runtime effect until `controller-input` lands. The tooltip says so.
