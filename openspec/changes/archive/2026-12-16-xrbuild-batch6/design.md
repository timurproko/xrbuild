## Apps sidebar

Keep the Apps tab strip, independently scrolling list and non-scrolling footer in that DOM order. Render the existing add action in the footer on the same inventory states that already show it, including the empty workspace; do not add an Archive or search action. Keep the existing handlers and shared add-button styling. The footer follows the list in normal flow when everything fits, so the short sidebar stays compact.

When the card is height-constrained, let the list shrink while the footer keeps its height. Reuse the current sidebar inset and list-to-button spacing. Keep the list's sticky section headers and scroll restoration tied to the same scroll region. Use a subtle themed separator or fade at the lower scroll edge when more rows remain below, without covering a focused row, intercepting pointer input or reserving extra space. Keeping the footer outside the scrollport avoids overlaying the last project or forcing special focus handling. Observe card and row sizes. Pin only when the scrollport above the footer can show the tallest row and its sticky heading together. Otherwise put the same button at the end of the uncapped sidebar and let the page scroll the list, without imposing a fixed row height or viewport breakpoint. Measure the potential pinned space independently of that fallback. Reveal the button if it had focus before it moved.

## Sidebar verification

Use the existing control-panel browser harness and synthetic projects to exercise a short viewport with overflowing sections. Check that the action stays in the same position at the top and bottom, the final row is fully above it, Tab and Shift+Tab traverse between the final list control and the footer, and Archive does not gain an action. Keep the existing geometry and sticky-header checks for short and scrolling lists. Capture matching before/after screenshots on a disposable loopback panel with synthetic data, then stop that panel and its browser.

## Panel connectivity

Use the document's restart lifecycle, not the presence of a specific dialog: Update follows the replacement with a notice instead of the manual Restart dialog. Trace the Update completion and change events to the reads they start and exercise an actual in-flight read in a disposable browser fixture. Dropped connections and explicit restart refusals are expected during the restart; real HTTP/action errors remain visible. Distinguish transport failures from business errors, coalesce unexpected disconnect feedback, and clear it when the existing heartbeat sees the panel again. Do not retry writes or override existing session-close or restart-recovery behavior.

## Connectivity verification

Exercise the Update announcement, in-flight read rejection, temporary outage and replacement panel reload in a targeted browser regression. Cover ordinary network loss with clear reconnecting feedback and recovery, and preserve the existing explicit restart tests.

## Browser Dev launch transport

Put the already encoded dev target in the wrapper URL fragment so the wrapper's HTTP request never includes it. Keep route, token and session in their existing query fields. The wrapper reads the fragment and applies its loopback validation before setting the iframe source; it continues to bind its bridge to the validated origin and existing scope. Keep the inner dev URL and settings serialization unchanged.

Save a near-limit Unicode settings payload through the real manifest API, launch Browser Dev through the panel, and load the captured wrapper in Chromium. A disposable separate-origin dev page observes the decoded launch parameters. Cover rejecting a non-loopback target and preserve the existing notice and close relay assertions.

## Live Hands tracking chip

Use the native tracker state and positive frame rate already carried on the selected app's run status. Keep preset and mesh diagnostics authoritative and reject status from a different app or preset. Read the matching live mesh diagnostic while Stopping without re-enabling the run-scoped editor. While an app is stopping, keep showing Running if its tracker still reports frames; clear it when tracking stops or the run ends. Repaint in place through the existing status event path. Exercise idle, starting, running, stopping and failure transitions in the browser fixture without starting a device.
