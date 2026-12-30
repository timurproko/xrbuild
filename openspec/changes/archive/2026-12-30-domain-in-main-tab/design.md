## Where the value lives

`main.domain` is a group of the Desktop Run payload, checked by the packager's own Domain rule. The projection onto the app sets `domain` when the value is present and removes it when it is empty, so everything that reads the projected app (Build, Export) sees the admitted Domain without a second path. App General no longer writes the app's `domain`; the app's own value stays as the default a preset does not name.

## Why Desktop alone

Station has no Run presets of its own: Build maps every native choice to Desktop's values. One Desktop Domain therefore serves both platforms. A Domain saved with a Headset or Browser preset would never reach a package, so those blocks get no Main tab.

## Saved tab order

A browser saves the tab order with every known key. A saved order without `main` gets Main first; once the person drags it, their order is kept.

## Consequence of a preset's Domain

A preset with another Domain sends the next package to a new, empty folder. The old folder and its data stay as they were.
