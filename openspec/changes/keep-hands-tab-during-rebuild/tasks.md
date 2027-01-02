## 1. The Hands tab stays as it was while plugins rebuild

- [x] 1.1 Keep the plugin list last read outside a rebuild and decide the Hands tab from it while one runs.

## 2. Input reads Refreshing only for a Hands listed before the rebuild

- [x] 2.1 Count a hidden multi-select choice as pending during a rebuild only when the facts read before it offered the choice; cover it in a unit test.

## 3. Browser tests cover the rebuild

- [x] 3.1 Cover the Hands tab and Input on Desktop and Browser, and the Hands page's Skeleton provider, while plugins rebuild.

## 4. The Hands preset status reads Refreshing while plugins rebuild

- [x] 4.1 Show a preset status read during a rebuild that misses the hand mesh plugin as Refreshing, unless the status read before said the same, and read it again once the rebuild ends; cover it in a unit test and a browser test.
