## Why

Small look fixes on the Apps page and the header's render rate, gathered in one change. With a drawer (Jobs, Logs,
Recordings) open, the main scrollbar ran from the header to the drawer's edge, losing the space it keeps above and below
itself with the drawer closed, and once a tall drawer left the Apps list no scrolling of its own, its section headings
stuck mid-page over its cards. The App card titled an app's own settings App but its own library's settings by the
library's name, so UI Kit showed a UI Kit tab for its own settings, and Theme's colour stood in a labelled column of its
own, where other places put an unlabelled swatch right after the dropdown it colours. The header's render rate was
titled App render rate on Apps and View render rate on Hands, where a short Rendering reads better beside the
hand-tracking rate. The capture button's menu named Photo and Hands with no icon, where the button itself shows a camera
or a hand.

## What Changes

- The main scrollbar keeps the gap below the header and above the bottom edge (the status bar, or an open drawer) that
  it has with the drawer closed, from the same rule, at every drawer height and while the drawer is dragged, on every
  page whose workspace scrolls.
- While the Apps list has no scrolling of its own, its section headings scroll with their cards; while it is pinned they
  stick at its top as before.
- An app's own library shows under the App tab. If the app has its own settings too, both show in the one App tab, its
  own first. Another app's library keeps its tab named by that app (UI Kit, Voice). Saved values and their keys stay.
- A colour parameter declared right after the dropdown it applies for (UI Kit's Accent colour, after Theme) is drawn as
  an unlabelled swatch right after that dropdown, in the dropdown's field, the way Pointer's Mode shows its colour. It
  still shows only while it applies and keeps its spoken name.
- The header's render-rate tooltip reads Rendering on Apps and Hands; Hands keeps the frame time on its second line.
- Each row of the capture menu starts with its kind's icon, the one the capture button shows, in the row's colour; the
  check stays at the right and the menu keeps its width.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: the app's own library under App, and a dropdown's own colour after the dropdown.
- `app-settings`: the App tab holds the app's own library after its own settings.
- `control-panel`: content under the drawer keeps its closed look, the render rate is named Rendering, and the capture
  menu shows each kind's icon.

## Impact

The overlay scrollbars (`design-system/enhancers/scrollbars.js`), the App card (`features/settings/sections/app.tsx`),
its model (`features/apps/run-params/settings-models.js`, `state/types.ts`, `shared/models/app-subtabs.ts`), two layout
rules in `pages/style.css`, the render-rate tooltip (`features/apps/debug.js`, `features/apps/header-rates.js`,
`pages/hands.ts`), the capture menu (`features/recordings/recordings.tsx` and `recordings.css`) and the Design section's
Color and Stat pages. Manifests, saved settings, the settings routes and the apps
that read the settings are unchanged.
