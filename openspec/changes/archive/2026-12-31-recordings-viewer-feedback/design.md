## Context

The viewer is a modal dialog inside the Recordings drawer. Its three-dot menu was a ContextMenu, which the Apps page's
window-wide click handler hides on any click outside a menu, so the click that opened it also closed it. Desktop and
Station runs use the same display host, which answers each photo request with whether its view was 3D; the panel kept
that answer for Station only.

## Goals / Non-Goals

Fix each reported fault where it starts, with the panel's existing components. Do not convert photos saved before the
fix: their records hold no stereo fact, and a picture's width is not one.

## Decisions

- The viewer's menu is the shared Popover, which closes itself on an outside press and Escape and is drawn in the top
  layer above the modal viewer. The page-wide close already leaves Popover menus alone.
- The capture service trusts the host's stereo answer on every native platform instead of testing for Station.
- One Viewer frame draws every format; a format only says which parts it has (eye switch, copy, menu rows, transport).
  The timeline is a design-system component so a video viewer can use the same one.
- The idle mark is set on the dialog element directly rather than through React state, so the press that follows a
  pointer move already reaches the bar instead of landing on a bar that is still fading in.
- In and Out saves run one at a time, each with the revision the previous save returned, because every save changes the
  take's revision and the Recorder refuses a stale one.

## Risks / Trade-offs

- A host that wrongly reports 3D would now mark a Desktop photo side by side; the host reports the view it drew, the
  same answer Station photos already relied on.
- Without Replay in running app, a saved take reaches a running app only through the Recorder's own requests, which
  nothing in the panel sends; the person asked for the button to go.
