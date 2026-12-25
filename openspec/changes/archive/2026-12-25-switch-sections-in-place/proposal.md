# Proposal

## Why

Apps, Plugins and Settings are one document, yet each product-menu click between them was a full page load that fetched every panel file again and showed the Loading card.

## What Changes

- A plain click on Apps, Plugins or Settings in the product menu switches the section inside the same document, with no page load.
- The address follows with `history.pushState`; Back and Forward switch the section again.
- Modified clicks (new tab or window) stay normal links.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: in-place switching among Apps, Plugins and Settings.

## Impact

The product menu handler in the panel header; one browser test. No change to routes, DOM ids, classes or data attributes, or to the other menu destinations, which still open their own pages.
