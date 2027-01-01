## Context

The App card draws the app's own settings (General, then each `appSettingSections` section) and each library's
parameters as sections, one tab each when the card is folded. A library may split its parameters with value-less
headings, drawn as sub-headings. Display > Controller already shows one controller at a time under the design system's
`SecondaryTabs` (Left and Right), keeping the pick in this browser.

## Decisions

- The flag lives where each group is declared: `subtab: true` on an `appSettingSections` entry, and on a library heading.
  A library heading already starts a group, so marking it a small tab needs no new parameter kind, and the runtime's
  declaration check (used by both the runtime and the panel server) validates it with the other kinds.
- Own settings: with a `subtab` section, the first tab keeps its key (`general`) and title (App) and holds the small tabs:
  General, then each `subtab` section. Its saved place and selection among the card's tabs stay as they were. Keys inside
  are the ones the sections already had (`general`, `own-<label>`).
- Library: a `subtab` heading takes no `when`, so small tabs never appear or disappear with another value. Parameters
  before the first such heading are pinned above the strip; a small tab's key is its heading's parameter name.
- Drawing: one small component draws the strip and a panel per tab, every panel mounted and the unselected ones hidden.
  Fields keep their names and save routes, so the card's existing save, live-edit, lock and Stop paths see them as before.
- Dots: a field's error, or a device field's not-connected warning the model already computes for its label, puts a
  warning dot on its small tab, labelled with what it says; the section's tab shows the first small tab's dot, naming it.
  `SecondaryTabs` draws the dot with the same `data-dot` rule as `Tabs`.
- The pick is stored per strip (`panel.appSubtab.own`, `panel.appSubtab.<library id>`) through the panel's stored-value
  hook, written only by a person's pick. A stored key that is not a current tab shows the first tab and is kept, as
  Controller's Left and Right do.
- The check for an app without `subtab` is that nothing changes: the model returns the same sections and the card the
  same markup, and the App card's existing browser test and its screenshots hold.

## Risks

- A section's heading name changes its small tab's key, so a renamed heading forgets the kept pick for that library and
  shows the first tab. This matches how a renamed section loses its saved tab place.
