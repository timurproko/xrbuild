## Why

An app's App card lists its own settings and each library's parameters as tabs of the card, with sub-headings inside a
library. An app with many settings has no way to group them into a few views inside one tab, the way Display > Controller
shows one controller at a time under its small Left and Right tabs. Apps need to declare such groups in `app.json`,
without library-specific panel code, while apps that declare none keep the card they have.

## What Changes

- A section in `appSettingSections` may add `"subtab": true`. With at least one, the App tab shows small tabs at its top:
  General first (the settings no section names; left out when empty), then each such section in its listed order. Other
  sections stay tabs of their own. A section takes only `label`, `settings` and `subtab`, and `subtab` must be `true`.
- A heading in `componentLibrary.parameters` may add `"subtab": true`. Each such heading is one small tab holding the
  parameters after it up to the next one; plain headings stay sub-headings inside it, and parameters before the first
  stay above the small tabs, always shown. `subtab` is allowed only on a heading, only as `true`, never with `when`, and
  at most 8 times per library. The runtime's declaration check refuses anything else, and the panel uses the same check.
- The small tabs are the design system's `SecondaryTabs`, at the top of their section under its pinned settings, in the
  card's folded and expanded modes. The panels of unselected small tabs stay drawn and hidden, so saving, live changes,
  next-start locks and Stop restoring saved values work as they do for shown settings.
- `SecondaryTabs` gains the status dot with a label that `Tabs` has. A small tab shows a warning dot for a field error or
  a chosen microphone that is not connected, and its section's tab shows one too.
- The small tab a person picks is kept in this browser, per strip, under `panel.appSubtab.own` and
  `panel.appSubtab.<library id>`. Nothing is written until a person picks; a kept tab that is gone shows the first tab
  and stays kept.
- The app settings guide and the component parameters guide document both declarations.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-settings`: Sections marked `subtab` are small tabs of the App tab, and section validation accepts `subtab: true`.
- `app-library-parameters`: Headings marked `subtab` group a library's parameters into small tabs, with a dot for what
  needs a look.
- `control-panel`: Secondary tabs can show a status dot with a label.

## Impact

The app setting sections model and its validation, the runtime's component declaration check and types, the App card's
drawing and models, the design system's `SecondaryTabs` and its stylesheet, its Design page, and the two guides. No app
changes what it shows: no embedded or template app declares `subtab`.
