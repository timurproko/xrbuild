## Decisions

- **One document, lazy pages.** `design-system.html` mounts one React shell into `#design-layout`. `pages.ts` owns each page's
  id, group and name; `pages/<id>.tsx` default-exports `definePage(...)` and loads only when opened.
- **Variants are React nodes.** A tile whose markup a script finishes after drawing (`plain`) omits `data-react-root` so
  the shared enhancers reach it. Blocks that need mocked requests or a script-drawn document stay fixture documents under
  strict CSP in `ui/gallery/fixtures/`, drawn in frames, so no tile sends a real request.
- **Old links.** `legacy.ts` maps each old `?case=&state=` to the nearest page; an unknown case opens the first page.
- **Tests.** Fixture-specific tests open the fixture document directly; library tests read the same page list as the sidebar.
- **Dropped patterns.** The five unused patterns had no consumer outside the gallery, so their styles are removed.
