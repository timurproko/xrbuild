## 1. Platforms and package fields through an Update restart

- [x] 1.1 Save every plugin answer that carries its services as the last known list, also while a Rebuild is pending
- [x] 1.2 Browser test: an Update restart, keeping the document and reloading it, shows the Build tab as before

## 2. Extension tabs and run controls through a restart

- [x] 2.1 Remember each extension's console tabs and run control drawing in the browser
- [x] 2.2 Draw them disabled in a page a restart reloads until the extension mounts, and drop them when the panel no longer serves it
- [x] 2.3 Browser test: a plugin the Update removed goes once the new panel has loaded
