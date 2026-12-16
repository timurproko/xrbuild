## Approach

Keep the Apps tab strip, independently scrolling list and non-scrolling footer in that DOM order. Render the existing add action in the footer on the same inventory states that already show it, including the empty workspace; do not add an Archive or search action. Keep the existing handlers and shared add-button styling. The footer follows the list in normal flow when everything fits, so the short sidebar stays compact.

When the card is height-constrained, let the list shrink while the footer keeps its height. Reuse the current sidebar inset and list-to-button spacing. Keep the list's sticky section headers and scroll restoration tied to the same scroll region. Use a subtle themed separator or fade at the lower scroll edge when more rows remain below, without covering a focused row, intercepting pointer input or reserving extra space. Keeping the footer outside the scrollport avoids overlaying the last project or forcing special focus handling.

## Verification

Use the existing control-panel browser harness and synthetic projects to exercise a short viewport with overflowing sections. Check that the action stays in the same position at the top and bottom, the final row is fully above it, Tab and Shift+Tab traverse between the final list control and the footer, and Archive does not gain an action. Keep the existing geometry and sticky-header checks for short and scrolling lists. Capture matching before/after screenshots on a disposable loopback panel with synthetic data, then stop that panel and its browser.
