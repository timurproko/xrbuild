---
name: build-ui
description: Build or change a page, card, dialog or control in the control panel from the design system's components, tokens and samples. Read before writing UI under packages/control-panel/ui, including a plugin's settings, an AI tab or a headset view.
---

# Build UI from the design system

The panel has one design system. The **Design** section (`/design` in a development panel, **Dev → Design** in the app
menu) draws every component, every token and each distinct modal from the same source the app runs, so what it shows
is what your code will draw. A view built from it looks like the rest of the app without a redesign.

## Before you draw anything

1. Open `/design`. **Tokens** lists the colours, type, spacing, radius, shadows, sizes and motion; **Components** shows
   each part with its variants and states; **Samples** shows the app's own views and modals drawn by the code the app
   runs. Find the part or sample closest to your need. Its **Usage** block is the import and the call to copy.
2. Build only from `ui/design-system/components/index.ts`, `ui/design-system/composites/index.ts` and the calls a sample
   names (`ask()`, `toast()`, `rebuildProgressDialog()`). Take every colour, gap, radius and size from a token
   (`var(--ds-…)`). Write no class names, colours, sizes or shadows of your own, and no copy of a component's markup.
3. If nothing fits, add a prop to the nearest component or add a component (see "Add a component" in
   `docs/ui-components.md`), and add or update its Design page in the same change.

## Which part for which need

| Need | Use | Design page |
| --- | --- | --- |
| A settings row: label, control, hint, error | `PropertyField` for a declared setting; otherwise `Field` around the control | Setting field, Field |
| A choice from a list | `SelectField`, or `Select` inside a `Field` | Select |
| On or off | `Switch` in a form; `Toggle` in a row of actions; `Checkbox` in a list | Switch, Toggle, Checkbox |
| Two to four exclusive options | `Segmented` | Segmented |
| A number | `NumberInput`; with a range, `NumberSlider` | Number, Number slider |
| A group of short fields in one row | `CompactFields` | Field |
| Actions | `Button` (`variant="primary"`, `"danger"`, `action` for the fixed width), `IconButton` | Button, Icon button |
| A status | `Badge` with a `tone` | Badge |
| A notice inside a view | `Alert`; a passing message is `toast()` | Alert, Toast |
| A yes or no, a typed value, a destructive choice | `ask()` from `features/apps/api.js` | Ask dialog |
| A modal of your own | `<dialog className="ds-dialog">` with `Dialog`, or `DialogHeader` for a richer title row | Dialog, Modals |
| A job with output | `ProgressDialog`; a setup checklist's header is `ProgressStatus` | Progress dialog, Job progress |
| A card or a section | `Card`, `Collapsible` (with `count`), `Section`, `Panel` | Card, Collapsible |
| A list, or nothing in it | `ItemList` of `Item`; `EmptyState` | Item, Empty |
| Tabs and a sidebar | `Tabs`, `SecondaryTabs`, `Sidebar` with `SidebarList` | Tabs, Sidebar |
| Layout | `Stack`, `Flex`, `Grid`, `SplitPane`, `ScrollArea` | Stack, Flex, Grid |
| Waiting | `Spinner`; `BusyMark` on a busy button | Spinner, Button |
| Help text | `Text variant="help"` or `Help` | Typography |

## Checks

- `npm run check:types` type-checks the Design pages against the components, so a changed prop breaks the page that
  shows it.
- `test/design-gallery-browser.test.ts` fails when an exported component has no page whose Usage imports it, or when a
  token is missing from the Tokens pages.

## Labels

Every label starts with a capital and the rest stays lowercase unless a name; ids, file names, units and addresses keep their spelling. State words come from `ui/design-system/status-words.ts`. A small opener with a chevron (Output, Report, Details, Advanced) is the `Disclosure` component. `test/label-capitals.test.ts` checks it.
