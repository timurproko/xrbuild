## Context

The settings card already computes a visible, ordered section list for compact tabs and stacked fields. Its expanded heading is fixed to Runtime, and the Runtime section suppresses its own heading even when it is not first. The shared status bar renders manual Restart separately from the transient Reloading... state.

## Decisions

- Use the first visible item's tab label for the expanded title, and render the same labels over later sections. Fall back to Runtime when the recovery card has no sections.
- Keep the Hands adjustment action in its section heading, or put it in the card header when Hands supplies the title. Keep Run presets and the chevron in the header.
- Keep the leading label visible when compact tabs reveal and retain reduced-motion behavior. Leave section keys, focus, selection and order storage unchanged.
- Offer manual Restart only under More when panel code or an unswapped stylesheet actually needs it. Keep the existing maintenance priority, disabled reasons, confirmation, and failure recovery. Do not start a server restart in response to a browser reload.
- Keep Reloading... during the existing handoff, then clear it without presenting an inline Restart action.
- In the app's Hands dialog only, disable the Presets icon while the first list request is pending. Background refreshes keep the usable list available; a failed first request keeps Retry reachable. The runtime lock takes precedence.
- Separate the Anti-aliasing menu order from the runtime's mode order. Put Off first and Auto second; leave the other modes in their original order and preserve the selected value. Ambient Occlusion has no Auto choice and already starts with Off.
- Exercise drag, expansion and reload in hosted project-settings Chrome. Exercise the status bar's More and reload paths in hosted Chrome using the public panel fixture. In the Hands dialog, hold and release the real list request to check clicks before and after the list is available. Capture comparable visible states without private data.
- Apply the same Platform row layout rule to Embedded and Dev server without changing either toggle.
- Use display defaults for unknown Render fields without changing effective settings, quality matching or storage.
- Share the App label between the expanded heading and the compact app settings tab.
