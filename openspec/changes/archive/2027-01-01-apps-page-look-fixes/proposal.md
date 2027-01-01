## Why

Small look fixes on the Apps page and the header's render rate, gathered in one change. With a drawer (Jobs, Logs,
Recordings) open, the main scrollbar ran from the header to the drawer's edge, losing the space it keeps above and below
itself with the drawer closed, and once a tall drawer left the Apps list no scrolling of its own, its section headings
stuck mid-page over its cards. The App card titled an app's own settings App but its own library's settings by the
library's name, so UI Kit showed a UI Kit tab for its own settings, and Theme's colour stood in a labelled column of its
own, where other places put an unlabelled swatch right after the dropdown it colours. The header's render rate was
titled App render rate on Apps and View render rate on Hands, where a short Rendering reads better beside the
hand-tracking rate. The capture button's menu named Photo and Hands with no icon, where the button itself shows a camera
or a hand. An archived project found by search carried an amber Archived badge, the colour of states that need
attention, and a neutral badge on a list row drew in the row's own grey, leaving only a word. The Recordings viewer's header had the page's darker background, a line under it, the platform in a pill and
smaller icons, so it looked unlike the main header it replaces.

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
- An archived project's badge on the Apps list's row and its card's archived tag are grey labels whose pill shows on
  each; amber stays for the changed-icon tag.
- The Recordings viewer's header takes the main header's background with no line, shows the platform as the grey second
  word after the name as Apps follows XR Build, and draws Copy, More actions and Close at the main header's icon size in
  its grey, for photos, stereo photos and Hands takes.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: the app's own library under App, and a dropdown's own colour after the dropdown.
- `app-settings`: the App tab holds the app's own library after its own settings.
- `control-panel`: content under the drawer keeps its closed look, the render rate is named Rendering, the capture
  menu shows each kind's icon, and an archived project is marked in grey.
- `hand-recorder`: the viewer header has the main header's look.

## Impact

The overlay scrollbars (`design-system/enhancers/scrollbars.js`), the App card (`features/settings/sections/app.tsx`),
its model (`features/apps/run-params/settings-models.js`, `state/types.ts`, `shared/models/app-subtabs.ts`), two layout
rules in `pages/style.css`, the render-rate tooltip (`features/apps/debug.js`, `features/apps/header-rates.js`,
`pages/hands.ts`), the capture menu and the viewer's header (`features/recordings/recordings.tsx` and `recordings.css`),
the Archived badge and tag (`features/apps/sidebar-project-list.tsx`, `pages/style.css`, `features/apps/workflow/card.js`,
`features/apps/workflow-card.tsx`, `state/workflow-types.ts`) and the Design section's Color and Stat pages. Manifests, saved settings, the settings routes and the apps
that read the settings are unchanged.
