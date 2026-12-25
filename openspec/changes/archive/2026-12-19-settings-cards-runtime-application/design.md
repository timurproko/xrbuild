# Design

## Context

The lower part of an app's Run, Publish and Build views is two React cards in `ui/features/settings/settings-card.tsx`: the Settings card, drawn from a section registry with tabs when folded, and the App card after it, which stacks the app's own settings, each library's parameters and the controller map. The switch block in `ui/react/blocks.tsx` draws a plain switch, or one with a word on each side. The desktop frame-rate governor is a Run declaration switch in General.

## Goals / Non-Goals

Show each switch's state in words, rename the two cards to Runtime and Application, move the governor to Render as Adaptive FPS and let Application fold to tabs, all without changing a saved value or key. Changing the HTML switches outside the React cards, such as those on the Plugins page, is not part of this change.

## Decisions

- The switch block draws both words after the input and the stylesheet hides the one that does not match `:checked`. A click updates the word before any redraw, and the words are `aria-hidden` because the input already states its checked state. Side labels replace the words.
- One hook, `useFoldingTabs`, holds a card's fold, remembered tab and saved tab order and listens for `xrb-tabs-reordered`; Runtime and Application both use it with their own storage keys and strip labels, so reordering one card's tabs never moves the other's. Runtime keeps the keys it had; Application uses `panel.applicationTab`, `panel.applicationCollapsed` and the strip label "Application sections". Application starts unfolded, as the App card looked.
- Application's sections keep classes of their own (`app-settings-group`, `app-section-tabs`, `#app-sections`) so code that finds Runtime's sections and tabs never finds Application's.
- `appSettingSections` is a top-level manifest key the panel reads and the runtime never sees: the runtime receives resolved settings and refuses unknown fields on a setting. Each entry names a label and the IDs of settings it holds; General keeps the rest, so an app that declares no sections looks as before with its settings under General. An invalid list is refused by manifest validation, and the panel ignores an invalid entry while drawing.
- Placement `render` puts a Run declaration switch in the Render section. When the active platform shows no Render section, the switch stays with General's switches, so it never disappears. The setting's storage key and DOM id stay.

## Risks / Trade-offs

- Tests and code that find sections by class could find Application's sections → Application uses its own classes and ids, and browser tests check both cards fold and reorder apart.
- A word beside every switch takes room → the words are short and small, the same size as side labels.
- A manifest whose author expects sections without declaring them → Application shows their settings under General, as before.

## Migration Plan

No saved data or settings change. Runtime keeps its saved tab order, remembered tab and fold keys. Reverting the change restores the Settings and App cards; an `appSettingSections` key written meanwhile would then be refused by manifest validation, so remove it before reverting.
