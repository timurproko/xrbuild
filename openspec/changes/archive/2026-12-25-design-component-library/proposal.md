## Why

The Design page is a case picker with eleven cases, several named for their implementation ("React blocks", "Composites
(React)") and a sidebar of long sentence-like rows. It does not read as a finished component library, and it is hard to
find one component or see how to use it.

## What Changes

- `/design` becomes one component library in the style of a documentation site's component list. The header case picker
  and its eleven cases are removed.
- One sidebar lists 72 pages in nine groups (Foundations, Actions, Forms, Navigation, Overlays, Feedback, Layout, Data,
  Blocks), each named in one or two words, as compact rows with names only. Its search is the Apps search bar.
- Each page shows its group, name, a one-line description, where it is used, one tile per variant and a Usage block with its
  import, drawn by the component itself. A page is addressed as `/design?page=<id>`; old `?case=` links open the nearest page.
- New pages: Plugin card, Run dock, Status bar, Hands panel, Swatch and Recovery. `SidebarList` gains a compact variant.
- One file per page in `ui/gallery/pages/`, registered in one list that the sidebar and the tests read.
- Five patterns nothing used are dropped with their styles: Key-value list, Inline edit, Metric, Checker and Path text.
- No file, label or heading of the library says "React".

People using the panel notice the new Design page only in Dev launches; every other page is unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: the Design page is a component library; the case-based gallery requirements are replaced.
