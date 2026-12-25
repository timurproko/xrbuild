## Context

The primitives part left the tab strip, card, list-row, layout and mount code as copies in views.

## Decisions

- **DOM contract kept.** Every component draws the ids, classes and data attributes its view had; the Hands page rendered before and after differs only by added classes.
- **One strip, per-tab escape hatches.** `Tabs` takes a class, id, handlers and content per tab, so the console's status-bar items and the sidebar's drop targets use it without a second component. The strip applies the saved order with `applyTabOrder`.
- **Overflow is a slot.** The strip places the page's overflow menu after its tabs; the Hands part moves its measuring and menu in.
- **Storage hook outside the design-system folder.** The hook reads browser storage, so it lives in `ui/shared/storage.ts`; the components take the folded state as props and stay below the boundary test.
- **Layout classes.** `Flex` keeps `.row`'s rules under a second name, and `Grid` carries the settings grid's rules; pages keep their legacy class names beside them.
