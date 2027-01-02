## Why

An Update can change an extension's server module before the panel restarts. The old panel correctly retires it, but its shorter list makes the page discard the contribution and remember that shorter list for the replacement page.

## What changes

Keep the last drawn contribution disabled while the Update restart is pending, without reviving its retired server operations. Accept the replacement panel's list, or the old panel's list if the restart fails, as authoritative.

## Impact

The shared extension host and console on panel pages, including Recordings and extension run controls.
