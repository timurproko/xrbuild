## 1. Shared parts

- [x] 1.1 Add `Swatch` and `Recovery`; give `Select` a summary, a one-shot pick and a change callback; give the number with slider a trailing control.
- [x] 1.2 Let `PropertyField` draw a number with a slider and keep `surface="drawn"` for the design gallery.

## 2. The page

- [x] 2.1 Mount the Hands page as one React root with a store and callbacks; remove the document queries from `hands/tabs.tsx`.
- [x] 2.2 Draw the Setup, Display, adjustment, post-processing and layer forms from the primitives.
- [x] 2.3 Publish the page's own models (provider, recovery, tabs and overflow, dots, fullscreen, view options, layer picker) and receive changes through callbacks.
- [ ] 2.4 Move the adjustment, post-processing and layer-section editors onto the page store. Deferred to the structure part, which separates logic from views; until then they adopt their controls by data attribute.

## 3. Tests and documentation

- [x] 3.1 Re-type the tests that read a provider as a select; add the page-components test.
- [x] 3.2 Update `docs/ui-components.md`, `ui/DESIGN-SYSTEM.md` and the specs.
