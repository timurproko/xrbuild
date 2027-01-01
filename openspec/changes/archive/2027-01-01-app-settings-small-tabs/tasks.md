## 1. Own settings in small tabs

- [x] 1.1 A section marked `subtab` is a small tab of the App tab after General; other sections stay tabs of their own
- [x] 1.2 Manifest validation accepts `subtab` only as `true` and no key but `label`, `settings` and `subtab`

## 2. Library parameters in small tabs

- [x] 2.1 A heading marked `subtab` starts a small tab up to the next one; earlier parameters stay above, plain headings stay sub-headings
- [x] 2.2 The runtime's declaration check refuses `subtab` on another kind, as another value, with `when` or more than 8 times

## 3. Drawing, dots and the kept pick

- [x] 3.1 The small tabs sit at the top of their section under its pinned settings, folded and expanded, with unselected panels hidden, not removed
- [x] 3.2 `SecondaryTabs` draws a status dot with a label; a small tab and its section's tab show one for a field error or a microphone not connected
- [x] 3.3 A person's pick is kept per strip under `panel.appSubtab.own` and `panel.appSubtab.<library id>`
- [x] 3.4 Test: grouping, validation and dots; a browser test with an app declaring both in the panel

## 4. Documentation

- [x] 4.1 The app settings and component parameters guides document both declarations
