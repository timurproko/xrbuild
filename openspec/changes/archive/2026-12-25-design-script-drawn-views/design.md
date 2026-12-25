## Decisions

- **Scripts keep the lifecycle, components draw the markup.** A toast keeps its layer, timers and de-duplication in
  `toast.js`; the preset menu keeps its state and persistence in `mountPresetMenu()`. Each redraw is one `flushSync` render of
  a snapshot, so a caller that reads the nodes on the next line still finds them.
- **React never rewrites what it did not change.** Attributes a script sets (hidden, aria-expanded, floating position) stay,
  because the props the components receive for those elements are constant.
- **Pre-React paint stays declared in the page.** The Loading card and the Reloading placeholder are in the page's HTML so
  they show before React loads; React draws the same markup over them afterwards.
- **No nested flush.** React refuses `flushSync` inside its own effect, so the two mounts a React card starts (Run presets and
  the controller map) draw right after the commit.
