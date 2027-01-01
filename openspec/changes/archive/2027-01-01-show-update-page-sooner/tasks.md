## 1. Update page

- [x] 1.1 The Update hand-off waits for packages and a fresh plugin list, not for the host read
- [x] 1.2 Component readiness is shared, hashed again only after a size and modification-time change or a rebuild
- [x] 1.3 Tests: an edited source and a finished rebuild are each seen at the next ask; concurrent asks share one run

## 2. Restart and tabs

- [x] 2.1 A reloaded page keeps the console drawer on the plugin tab it showed
- [x] 2.2 The tab underline follows the selected tab
