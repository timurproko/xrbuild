# Proposal

## Why

A preset saved on the Debug page now reaches the app running from the panel at once, but the Widgets library disabled its rows while an app ran. A running app's preset could lose cards or change their order live, but could not gain one without stopping the app.

## What Changes

- While an app runs, the Widgets rows keep their outlined tile and grip, and a click, keyboard activation or drag onto the board adds a widget, as while stopped.
- Save preset then shows the added widget in the running app at once, through the existing live preset save.
- The list itself still keeps the groups and rows it shows while stopped, and the gears still work.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `debug-module`: Widgets rows add widgets while an app runs.

## Impact

The Debug plugin's board and stylesheet, one browser test and the Debug guide. No change to the panel server, the preset store, the runtime or packages.
