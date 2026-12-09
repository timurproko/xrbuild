## Context

The changes were made and checked one at a time in one development panel; each is small and local to the page or
server path it fixes.

## Decisions

- **Off-by-default plugins.** `xrb-plugin.json` may set `"enabledByDefault": false`. Such a plugin is enabled only while
  the user's preferences list it in `enabled` and not in `disabled`; every other plugin keeps the existing rule (on
  until listed in `disabled`). Turning a default-off plugin on adds it to `enabled`; turning it off removes it and adds
  it to `disabled`, so disabling always wins. Every place that lists disabled plugins uses one helper that includes
  default-off plugins never enabled.
- **Azure without its own switch.** The publisher declaration names no enabling setting, so the publisher is active
  exactly when the plugin is; its configuration fields lose `shownWhen` and the public warning moves to the
  description. Existing workspaces that had Azure on show it off once, because the old switch is not carried over.
- **Run waits instead of refusing.** Run and preview poll for up to 60 s while plugin services are changing or a
  rebuild is being prepared, then synchronize; the old refusal remains when the wait is set to zero.
- **Publish feedback through state.** A `preparingPublication` set drives the button's busy, disabled and spinner state,
  so the refresh that reloads projects cannot repaint the button as idle before the question opens.
- **Run version.** The run configuration takes its `appVersion` from the selected packager's package identity, the same
  value the Build tab shows, and from the platform plugin's version when no packager is available.
- **Spinner timing.** A settings save shows its heading spinner only after 300 ms, so quick saves do not flicker.

## Risks / Trade-offs

- Plugin settings saves still take tens of seconds while plugin services reload; the spinner explains the wait but
  does not shorten it. Making those saves faster is separate work.
