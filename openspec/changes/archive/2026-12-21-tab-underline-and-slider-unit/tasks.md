## 1. Draw the selected-tab underline in whole device pixels on every tab bar

- [x] 1.1 Paint the shared tab and search indicator as a bottom border, 1px rounded to the nearest device pixel, without a fill.
- [x] 1.2 Check every panel tab bar's underline thickness at a 187.5% display scale in a browser test, and read the indicator's border colour and width in the shared tab tests.
- [x] 1.3 Describe the device-pixel thickness in the UI components guide.

## 2. Show only the unit after an App setting slider

- [x] 2.1 Render the readout after an App slider only when the setting declares a unit, showing just the unit, and stop rewriting it as the value changes.
- [x] 2.2 Give a slider without a unit the row's remaining width.
- [x] 2.3 Check in the App slider browser tests that the readout is the unit, a unit-less slider has none, and the slider's accessible value still carries the number and unit.
- [x] 2.4 Describe the unit display in the development guide.
